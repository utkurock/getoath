import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { ContractError, arg } from "./chain.js";
import { type Db, getMeta, now, setMeta } from "./db.js";
import { TEMPLATES } from "./keeper.js";
import { type Market, locate } from "./markets.js";
import type { PoolRow } from "./pools.js";

/**
 * Testnet house wallets that keep the XLM pools from looking empty. Each joins one pool a day at a
 * random hour; on each day between 70% and 95% of them finish, attested by the verifier. The first
 * one is the sample account the web app's demo page shows.
 */
export const CROWD_SIZE = 80;
const DAY = 86_400;
const HOUR = 3_600;

/** The crowd's keys, derived from one secret so none of them is stored. */
export function crowdKeys(seed: string): Keypair[] {
  return Array.from({ length: CROWD_SIZE }, (_, i) =>
    Keypair.fromRawEd25519Seed(createHash("sha256").update(`oath-crowd:${seed}:${i}`).digest()),
  );
}

/** A number in [0, 1) that depends only on its inputs, so a restart replays the same day. */
function roll(seed: string, ...parts: (string | number)[]): number {
  return createHash("sha256").update([seed, ...parts].join(":")).digest().readUInt32BE(0) / 2 ** 32;
}

export interface DayPool {
  id: number;
  goal: number;
  opensAt: number;
  closesAt: number;
}

export interface Plan {
  poolId: number;
  commitAt: number;
  /** When the verifier attests the finish; null on a missed day. */
  finishAt: number | null;
}

/** The day's share of the crowd that finishes, between 70% and 95%. */
export function finishRate(seed: string, day: string): number {
  return 0.7 + 0.25 * roll(seed, day, "rate");
}

/** What wallet `index` does on `day`: the one pool it joins, when, and when it finishes, if it does. */
export function planFor(seed: string, day: string, index: number, pools: DayPool[]): Plan | null {
  if (pools.length === 0) return null;
  // Smaller goals draw more people: weights n, n-1, … 1 from the smallest goal up.
  const sorted = [...pools].sort((a, b) => a.goal - b.goal || a.id - b.id);
  const total = (sorted.length * (sorted.length + 1)) / 2;
  let pick = roll(seed, day, index, "pool") * total;
  const pool = sorted.find((_, i) => (pick -= sorted.length - i) < 0) ?? sorted[0]!;

  // Joins between 00:05 and 19:05 UTC; finishes at least an hour later, by 23:45.
  const commitAt = pool.opensAt + 300 + Math.floor(roll(seed, day, index, "commit") * 19 * HOUR);
  if (roll(seed, day, index, "finish") >= finishRate(seed, day)) return { poolId: pool.id, commitAt, finishAt: null };
  const earliest = commitAt + HOUR;
  const latest = pool.closesAt - 14 * 60;
  const finishAt = earliest + Math.floor(roll(seed, day, index, "finish_at") * Math.max(0, latest - earliest));
  return { poolId: pool.id, commitAt, finishAt };
}

const XLM_TEMPLATES = TEMPLATES.filter((t) => t.asset === "XLM").map((t) => t.key);

export class Crowd {
  readonly wallets: Keypair[];
  /** Calls sent today and not yet indexed, so a tick never sends one twice. */
  private sent = new Set<string>();
  private sentDay = "";

  constructor(
    private readonly db: Db,
    private readonly market: Market,
    private readonly verifier: Keypair,
    private readonly seed: string,
  ) {
    this.wallets = crowdKeys(seed);
  }

  /** The sample account shown to visitors. */
  get demo(): string {
    return this.wallets[0]!.publicKey();
  }

  async tick(t = now()): Promise<void> {
    await this.setUp();
    const dayStart = t - (t % DAY);
    const day = new Date(dayStart * 1000).toISOString().slice(0, 10);
    if (day !== this.sentDay) {
      this.sent.clear();
      this.sentDay = day;
    }
    const pools = this.db
      .prepare(
        `select p.* from schedule s join pools p on p.id = s.pool_id
         where s.day = ? and s.template in (${XLM_TEMPLATES.map(() => "?").join(", ")})`,
      )
      .all(day, ...XLM_TEMPLATES) as unknown as PoolRow[];
    const today: DayPool[] = pools
      .filter((p) => locate([this.market], p.id))
      .map((p) => ({ id: p.id, goal: p.goal, opensAt: p.opens_at, closesAt: p.closes_at }));
    if (today.length === 0) return;
    const ids = today.map((p) => p.id);

    for (const [index, wallet] of this.wallets.entries()) {
      const plan = planFor(this.seed, day, index, today);
      if (!plan) continue;
      const address = wallet.publicKey();
      const entry = this.db
        .prepare(`select pool_id, state from entries where address = ? and pool_id in (${ids.map(() => "?").join(", ")})`)
        .get(address, ...ids) as { pool_id: number; state: string } | undefined;

      if (!entry && t >= plan.commitAt) {
        const chainId = locate([this.market], plan.poolId)!.chainId;
        // 6: already in this pool; 12: already in another pool today.
        await this.once(`commit:${index}`, [6, 12], () =>
          this.market.chain.invoke(wallet, "commit", arg.address(address), arg.u32(chainId)),
        );
      } else if (entry?.state === "committed" && plan.finishAt !== null && t >= plan.finishAt) {
        const chainId = locate([this.market], entry.pool_id)!.chainId;
        // 7: not committed (already finished); 8: the proof window has closed.
        await this.once(`finish:${index}`, [7, 8], () =>
          this.market.chain.invoke(this.verifier, "attest", arg.u32(chainId), arg.address(address)),
        );
      }
    }
  }

  /** Sends a call once a day; a failure other than the expected `done` codes is retried next tick. */
  private async once(key: string, done: number[], call: () => Promise<unknown>) {
    if (this.sent.has(key)) return;
    this.sent.add(key);
    try {
      await call();
    } catch (err) {
      if (err instanceof ContractError && err.code !== null && done.includes(err.code)) return;
      this.sent.delete(key);
      console.error(`crowd: ${key}:`, err instanceof Error ? err.message : err);
    }
  }

  /** Funds each wallet from friendbot and links it in the pool contract, once. */
  private async setUp() {
    const key = `crowd_ready_${this.demo}`;
    const ready = Number(getMeta(this.db, key) ?? 0);
    for (let i = ready; i < this.wallets.length; i++) {
      const address = this.wallets[i]!.publicKey();
      const res = await fetch(`https://friendbot.stellar.org/?addr=${address}`);
      // 400: the account already exists.
      if (!res.ok && res.status !== 400) throw new Error(`crowd: friendbot ${res.status}`);
      if (!(await this.market.chain.read<boolean>("is_linked", arg.address(address)))) {
        await this.market.chain.invoke(this.verifier, "set_linked", arg.address(address), arg.bool(true));
      }
      setMeta(this.db, key, String(i + 1));
    }
  }
}

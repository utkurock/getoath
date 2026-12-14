import type { Keypair } from "@stellar/stellar-sdk";
import { type Chain, ContractError, Kind, arg } from "./chain.js";
import { type Db, now } from "./db.js";
import { type PoolRow, refreshPool } from "./pools.js";

const DAY = 86_400;
const STROOPS = 10_000_000n;
/** Pools close at 23:59 UTC. */
const CLOSE_OFFSET = DAY - 60;

interface Template {
  key: string;
  name: string;
  kind: Kind;
  goal: number;
  stakeXlm: bigint;
  /** UTC weekdays (0 = Sunday) the pool runs on; every day when omitted. */
  weekdays?: number[];
}

export const TEMPLATES: Template[] = [
  { key: "10k-daily", name: "10K Daily", kind: Kind.RunWalk, goal: 10_000, stakeXlm: 50n },
  { key: "5k-walk", name: "5K Walk", kind: Kind.Walk, goal: 5_000, stakeXlm: 20n },
  { key: "half-sunday", name: "Half Sunday", kind: Kind.Run, goal: 21_100, stakeXlm: 200n, weekdays: [0] },
  { key: "15k-steps", name: "15K Steps", kind: Kind.Steps, goal: 15_000, stakeXlm: 10n },
];

function dayKey(dayStart: number): string {
  return new Date(dayStart * 1000).toISOString().slice(0, 10);
}

/** Creates today's and tomorrow's pools. A pool opens for commits the day before it runs. */
export async function ensurePools(db: Db, chain: Chain, admin: Keypair, t = now()): Promise<void> {
  const today = t - (t % DAY);
  for (const dayStart of [today, today + DAY]) {
    const closesAt = dayStart + CLOSE_OFFSET;
    if (closesAt <= t) continue;
    const weekday = new Date(dayStart * 1000).getUTCDay();
    for (const tpl of TEMPLATES) {
      if (tpl.weekdays && !tpl.weekdays.includes(weekday)) continue;
      const day = dayKey(dayStart);
      const exists = db.prepare("select 1 from schedule where day = ? and template = ?").get(day, tpl.key);
      if (exists) continue;

      const { value } = await chain.invoke(
        admin,
        "create_pool",
        arg.str(tpl.name),
        arg.u32(tpl.kind),
        arg.u32(tpl.goal),
        arg.i128(tpl.stakeXlm * STROOPS),
        arg.u64(dayStart - DAY),
        arg.u64(closesAt),
      );
      const id = Number(value);
      db.prepare("insert into schedule (day, template, pool_id) values (?, ?, ?)").run(day, tpl.key, id);
      await refreshPool(db, chain, id);
      console.log(`keeper: created ${tpl.key} ${day} as pool ${id}`);
    }
  }
}

/** Pays every finisher of settled pools and sweeps the treasury's part. Both calls are permissionless. */
export async function settlePools(db: Db, chain: Chain, payer: Keypair, t = now()): Promise<void> {
  const pools = db
    .prepare(
      `select * from pools p where settles_at <= ? and (swept = 0 or exists
         (select 1 from entries e where e.pool_id = p.id and e.state = 'finished'))`,
    )
    .all(t) as unknown as PoolRow[];
  for (const pool of pools) {
    const finishers = db
      .prepare("select address from entries where pool_id = ? and state = 'finished'")
      .all(pool.id) as { address: string }[];
    for (const { address } of finishers) {
      try {
        const { value } = await chain.invoke(payer, "claim", arg.u32(pool.id), arg.address(address));
        db.prepare("update entries set state = 'paid', paid = ?, updated_at = ? where pool_id = ? and address = ?").run(
          String(value),
          now(),
          pool.id,
          address,
        );
      } catch (err) {
        // Already paid on-chain (e.g. the user claimed first); the indexer will catch up.
        if (!(err instanceof ContractError && err.code === 10)) throw err;
      }
    }
    if (!pool.swept) {
      try {
        await chain.invoke(payer, "sweep", arg.u32(pool.id));
      } catch (err) {
        if (!(err instanceof ContractError && err.code === 11)) throw err;
      }
    }
    await refreshPool(db, chain, pool.id);
    console.log(`keeper: settled pool ${pool.id}`);
  }
}

export function pruneExpired(db: Db, t = now()): void {
  db.prepare("delete from pairings where expires_at < ?").run(t - 3600);
  db.prepare("delete from sessions where expires_at < ?").run(t);
  db.prepare("delete from challenges where expires_at < ?").run(t);
}

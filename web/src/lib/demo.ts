import type { Entrant, Entry } from "./api";

/**
 * The demo account's first two weeks. The crowd went live on testnet on 17 December 2026, and a
 * contract cannot open pools in the past, so the days before are simulated here, for the demo
 * account only: one 5K–20K step pool a day in XLM, with a rest day, paid out by the contract's
 * own split. They are marked `simulated` and never reach the API or the chain.
 */
const START = Date.UTC(2026, 11, 17) / 1000;
const DAY = 86_400;
const DAYS = 15;
const UNIT = 10_000_000n;
const FEE_BPS = 1_000n;
const POOLS = [
  { name: "5K Steps", goal: 5_000, stake: 10n },
  { name: "10K Steps", goal: 10_000, stake: 20n },
  { name: "15K Steps", goal: 15_000, stake: 30n },
  { name: "20K Steps", goal: 20_000, stake: 50n },
];

/** mulberry32, seeded with a FNV-1a hash of the key: the same key always gives the same numbers. */
export function seeded(key: string): () => number {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The simulated days before the crowd went live, newest first. */
export function demoHistory(address: string): Entry[] {
  const rest = 1 + Math.floor(seeded(`oath-demo-rest:${address}`)() * DAYS);
  const entries: Entry[] = [];
  for (let d = 1; d <= DAYS; d++) {
    if (d === rest) continue;
    const r = seeded(`oath-demo-history:${address}:${d}`);
    // Smaller goals more often, as in the crowd.
    const roll = r() * 10;
    const tpl = POOLS[roll < 4 ? 0 : roll < 7 ? 1 : roll < 9 ? 2 : 3]!;
    const opensAt = START - d * DAY;
    const closesAt = opensAt + DAY - 60;
    const committed = 28 + Math.floor(r() * 48);
    const finished = Math.min(committed - 1, Math.max(1, Math.round(committed * (0.62 + 0.28 * r()))));
    const kept = r() < 0.78;

    // The contract's split: missed stakes, less the fee, shared evenly by the finishers.
    const stake = tpl.stake * UNIT;
    const missed = BigInt(committed - finished) * stake;
    const share = (missed - (missed * FEE_BPS) / 10_000n) / BigInt(finished);
    entries.push({
      poolId: -d,
      state: kept ? "paid" : "committed",
      paid: kept ? String(stake + share) : null,
      committedAt: opensAt + Math.round((5 + r() * 9) * 3600),
      result: kept ? "kept" : "burned",
      simulated: true,
      pool: {
        id: -d,
        asset: "XLM",
        contractId: "",
        chainId: -d,
        name: tpl.name,
        kind: "steps",
        goal: tpl.goal,
        stake: String(stake),
        opensAt,
        closesAt,
        settlesAt: closesAt + 1800,
        feeBps: Number(FEE_BPS),
        committed,
        finished,
        pot: String(stake * BigInt(committed)),
        share: String(share),
        status: "settled",
      },
    });
  }
  return entries;
}

/** What the simulated days won and lost, in stroops of XLM. */
export function demoNet(entries: Entry[]): bigint {
  return entries
    .filter((e) => e.simulated)
    .reduce((sum, e) => sum + (e.paid ? BigInt(e.paid) : 0n) - BigInt(e.pool.stake), 0n);
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * Everyone in one of the demo account's simulated pools: the demo account and as many made-up
 * accounts as the pool had, with the pool's count of finishers. In the order they joined.
 */
export function demoEntrants(entry: Entry, address: string): Entrant[] {
  const { pool } = entry;
  const r = seeded(`oath-demo-entrants:${pool.id}`);
  const share = BigInt(pool.share);
  const paid = String(BigInt(pool.stake) + share);
  const others = pool.committed - 1;
  // The demo account takes one finisher's place when it kept its oath.
  let finishers = pool.finished - (entry.result === "kept" ? 1 : 0);
  const list: Entrant[] = [{ address, result: entry.result, paid: entry.paid, committedAt: entry.committedAt }];
  for (let i = 0; i < others; i++) {
    const kept = r() < finishers / (others - i);
    if (kept) finishers--;
    let made = "G";
    for (let c = 0; c < 55; c++) made += BASE32[Math.floor(r() * 32)];
    list.push({
      address: made,
      result: kept ? "kept" : "burned",
      paid: kept ? paid : null,
      committedAt: pool.opensAt + 300 + Math.floor(r() * 19 * 3600),
    });
  }
  return list.sort((a, b) => (a.committedAt ?? 0) - (b.committedAt ?? 0));
}

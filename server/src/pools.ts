import type { ChainPool } from "./chain.js";
import { Kind } from "./chain.js";
import { type Db, now } from "./db.js";
import { type Market, locate, poolKey } from "./markets.js";

export interface PoolRow {
  id: number;
  name: string;
  kind: Kind;
  goal: number;
  stake: string;
  opens_at: number;
  closes_at: number;
  settles_at: number;
  fee_bps: number;
  committed: number;
  finished: number;
  swept: number;
}

/** Reads pool `chainId` from the market's contract into the row of its API id. */
export async function refreshPool(db: Db, market: Market, chainId: number): Promise<PoolRow> {
  const id = poolKey(market, chainId);
  const p: ChainPool = await market.chain.pool(chainId);
  db.prepare(
    `insert into pools (id, name, kind, goal, stake, opens_at, closes_at, settles_at, fee_bps, committed, finished, swept)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     on conflict (id) do update set committed = excluded.committed, finished = excluded.finished, swept = excluded.swept`,
  ).run(
    id,
    p.name,
    p.kind,
    p.goal,
    p.stake.toString(),
    Number(p.opens_at),
    Number(p.closes_at),
    Number(p.settles_at),
    p.fee_bps,
    p.committed,
    p.finished,
    p.swept ? 1 : 0,
  );
  return getPool(db, id)!;
}

export function getPool(db: Db, id: number): PoolRow | undefined {
  return db.prepare("select * from pools where id = ?").get(id) as PoolRow | undefined;
}

const KIND_NAMES: Record<Kind, string> = {
  [Kind.Run]: "run",
  [Kind.Walk]: "walk",
  [Kind.RunWalk]: "run_walk",
  [Kind.Steps]: "steps",
};

/** Share each finisher gets on top of their stake, matching the contract's integer math. */
export function shareOf(p: PoolRow): bigint {
  if (p.finished === 0) return 0n;
  const burned = BigInt(p.stake) * BigInt(p.committed - p.finished);
  const fee = (burned * BigInt(p.fee_bps)) / 10_000n;
  return (burned - fee) / BigInt(p.finished);
}

export function poolJson(p: PoolRow, markets: Market[], t = now()) {
  const { market, chainId } = locate(markets, p.id)!;
  return {
    id: p.id,
    asset: market.asset,
    contractId: market.chain.contractId,
    chainId,
    name: p.name,
    kind: KIND_NAMES[p.kind],
    goal: p.goal,
    stake: p.stake,
    opensAt: p.opens_at,
    closesAt: p.closes_at,
    settlesAt: p.settles_at,
    feeBps: p.fee_bps,
    committed: p.committed,
    finished: p.finished,
    pot: (BigInt(p.stake) * BigInt(p.committed)).toString(),
    share: shareOf(p).toString(),
    status: t < p.opens_at ? "upcoming" : t < p.closes_at ? "open" : t < p.settles_at ? "proving" : "settled",
  };
}

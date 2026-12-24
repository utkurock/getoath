import type { Keypair } from "@stellar/stellar-sdk";
import { ContractError, Kind, arg } from "./chain.js";
import { type Db, getMeta, now, setMeta } from "./db.js";
import { type Asset, type Market, locate, poolKey, poolRange } from "./markets.js";
import { type PoolRow, refreshPool } from "./pools.js";

const DAY = 86_400;
/** XLM and Stellar USDC both have seven decimals. */
const UNIT = 10_000_000n;
/** Pools close at 23:59 UTC. */
const CLOSE_OFFSET = DAY - 60;

interface Template {
  key: string;
  name: string;
  kind: Kind;
  goal: number;
  asset: Asset;
  /** In the asset's smallest unit. */
  stake: bigint;
}

// Four step pools a day in each asset, read from Apple Health on the phone; each runs 00:00–23:59 UTC.
export const TEMPLATES: Template[] = [
  { key: "5k-steps", name: "5K Steps", kind: Kind.Steps, goal: 5_000, asset: "XLM", stake: 10n * UNIT },
  { key: "10k-steps", name: "10K Steps", kind: Kind.Steps, goal: 10_000, asset: "XLM", stake: 20n * UNIT },
  { key: "15k-steps", name: "15K Steps", kind: Kind.Steps, goal: 15_000, asset: "XLM", stake: 30n * UNIT },
  { key: "20k-steps", name: "20K Steps", kind: Kind.Steps, goal: 20_000, asset: "XLM", stake: 50n * UNIT },
  { key: "5k-steps-usdc", name: "5K Steps", kind: Kind.Steps, goal: 5_000, asset: "USDC", stake: 1n * UNIT },
  { key: "10k-steps-usdc", name: "10K Steps", kind: Kind.Steps, goal: 10_000, asset: "USDC", stake: 2n * UNIT },
  { key: "15k-steps-usdc", name: "15K Steps", kind: Kind.Steps, goal: 15_000, asset: "USDC", stake: 3n * UNIT },
  { key: "20k-steps-usdc", name: "20K Steps", kind: Kind.Steps, goal: 20_000, asset: "USDC", stake: 5n * UNIT },
];

function dayKey(dayStart: number): string {
  return new Date(dayStart * 1000).toISOString().slice(0, 10);
}

/**
 * Creates today's pools in every market that has a contract. They open at 00:00 UTC and close
 * at 23:59 UTC, so only today's are ever on offer.
 */
export async function ensurePools(db: Db, markets: Market[], admin: Keypair, t = now()): Promise<void> {
  const dayStart = t - (t % DAY);
  const closesAt = dayStart + CLOSE_OFFSET;
  if (closesAt <= t) return;
  const day = dayKey(dayStart);
  for (const tpl of TEMPLATES) {
    const market = markets.find((m) => m.asset === tpl.asset);
    if (!market) continue;
    const { from, to } = poolRange(market);
    const stake = String(tpl.stake);
    // The pool must be the template's own: its market, name, kind, goal and stake, closing today.
    const fits = "id >= ? and id < ? and name = ? and kind = ? and goal = ? and stake = ? and closes_at = ?";
    const fitArgs = [from, to, tpl.name, tpl.kind, tpl.goal, stake, closesAt] as const;

    const booked = db.prepare("select pool_id from schedule where day = ? and template = ?").get(day, tpl.key) as
      | { pool_id: number }
      | undefined;
    if (booked) {
      const indexed = db.prepare("select 1 from pools where id = ?").get(booked.pool_id);
      const right = db.prepare(`select 1 from pools where id = ? and ${fits}`).get(booked.pool_id, ...fitArgs);
      // Not indexed yet, or the right pool: nothing to do. Otherwise it is some other pool; book the right one.
      if (!indexed || right) continue;
      db.prepare("delete from schedule where day = ? and template = ?").run(day, tpl.key);
      console.log(`keeper: pool ${booked.pool_id} does not fit ${tpl.key} ${day}; booking again`);
    }

    // A pool this keeper created on-chain whose id never reached the schedule (the process stopped
    // between the two) is adopted from the indexed pools, not created a second time.
    const orphan = db
      .prepare(`select id from pools where ${fits} and id not in (select pool_id from schedule) order by id limit 1`)
      .get(...fitArgs) as { id: number } | undefined;
    if (orphan) {
      db.prepare("insert into schedule (day, template, pool_id) values (?, ?, ?)").run(day, tpl.key, orphan.id);
      console.log(`keeper: adopted pool ${orphan.id} as ${tpl.key} ${day}`);
      continue;
    }

    const { value } = await market.chain.invoke(
      admin,
      "create_pool",
      arg.str(tpl.name),
      arg.u32(tpl.kind),
      arg.u32(tpl.goal),
      arg.i128(tpl.stake),
      arg.u64(dayStart),
      arg.u64(closesAt),
    );
    const id = poolKey(market, Number(value));
    db.prepare("insert into schedule (day, template, pool_id) values (?, ?, ?)").run(day, tpl.key, id);
    await refreshPool(db, market, Number(value));
    console.log(`keeper: created ${tpl.key} ${day} as pool ${id}`);
  }
}

/** Pays every finisher of settled pools and sweeps the treasury's part. Both calls are permissionless. */
export async function settlePools(db: Db, markets: Market[], payer: Keypair, t = now()): Promise<void> {
  const pools = db
    .prepare(
      `select * from pools p where settles_at <= ? and (swept = 0 or exists
         (select 1 from entries e where e.pool_id = p.id and e.state = 'finished'))`,
    )
    .all(t) as unknown as PoolRow[];
  for (const pool of pools) {
    const found = locate(markets, pool.id);
    if (!found) continue;
    try {
      await settlePool(db, found.market, found.chainId, pool, payer);
    } catch (err) {
      // 9: the ledger's clock trails ours by a few seconds and has not reached the settlement; the next pass will.
      if (err instanceof ContractError && err.code === 9) continue;
      // A pool that fails is tried again on the next pass and does not hold up the ones after it.
      console.error(`keeper: pool ${pool.id}:`, err instanceof Error ? err.message : err);
    }
  }
}

async function settlePool(db: Db, market: Market, chainId: number, pool: PoolRow, payer: Keypair): Promise<void> {
  const finishers = db
    .prepare("select address from entries where pool_id = ? and state = 'finished'")
    .all(pool.id) as { address: string }[];
  let unpaid = 0;
  for (const { address } of finishers) {
    try {
      const { value } = await market.chain.invoke(payer, "claim", arg.u32(chainId), arg.address(address));
      db.prepare("update entries set state = 'paid', paid = ?, updated_at = ? where pool_id = ? and address = ?").run(
        String(value),
        now(),
        pool.id,
        address,
      );
    } catch (err) {
      const code = err instanceof ContractError ? err.code : undefined;
      if (code === 9) throw err;
      // Already paid on-chain (e.g. the user claimed first); the indexer will catch up.
      if (code === 10) continue;
      // Anything else is this finisher's alone: the others are still paid, and this one is tried again next pass.
      unpaid++;
      console.error(`keeper: pool ${pool.id}: paying ${address}:`, err instanceof Error ? err.message : err);
    }
  }
  if (!pool.swept) {
    try {
      await market.chain.invoke(payer, "sweep", arg.u32(chainId));
    } catch (err) {
      if (!(err instanceof ContractError && err.code === 11)) throw err;
    }
  }
  await refreshPool(db, market, chainId);
  if (unpaid === 0) console.log(`keeper: settled pool ${pool.id}`);
}

/**
 * Marks every linked phone's account as linked in a market's contract. A phone links once,
 * through the API, which marks it in every contract; this catches up a contract added later.
 */
export async function linkMarket(db: Db, market: Market, verifier: Keypair): Promise<void> {
  const done = `links_${market.asset.toLowerCase()}`;
  if (getMeta(db, done)) return;
  const devices = db.prepare("select address from devices").all() as { address: string }[];
  for (const { address } of devices) {
    if (await market.chain.read<boolean>("is_linked", arg.address(address))) continue;
    await market.chain.invoke(verifier, "set_linked", arg.address(address), arg.bool(true));
    console.log(`keeper: linked ${address} in the ${market.asset} pools`);
  }
  setMeta(db, done, "1");
}

export function pruneExpired(db: Db, t = now()): void {
  db.prepare("delete from pairings where expires_at < ?").run(t - 3600);
  db.prepare("delete from sessions where expires_at < ?").run(t);
  db.prepare("delete from challenges where expires_at < ?").run(t);
}

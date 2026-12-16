import { type ChainEvent, EVENT_PAGE } from "./chain.js";
import { type Db, getMeta, now, setMeta } from "./db.js";
import { type Market, cursorKey, poolKey } from "./markets.js";
import { refreshPool } from "./pools.js";

function upsertEntry(db: Db, poolId: number, address: string, state: string, paid: string | null = null) {
  db.prepare(
    `insert into entries (pool_id, address, state, paid, updated_at) values (?, ?, ?, ?, ?)
     on conflict (pool_id, address) do update set state = excluded.state,
       paid = coalesce(excluded.paid, entries.paid), updated_at = excluded.updated_at`,
  ).run(poolId, address, state, paid, now());
}

/** Applies one event and returns the contract's id of the pool it touched. */
function apply(db: Db, market: Market, e: ChainEvent): number | undefined {
  const chainId = typeof e.topics[0] === "number" ? e.topics[0] : undefined;
  const poolId = chainId === undefined ? undefined : poolKey(market, chainId);
  const user = typeof e.topics[1] === "string" ? e.topics[1] : undefined;
  switch (e.name) {
    case "committed":
      if (poolId !== undefined && user) {
        upsertEntry(db, poolId, user, "committed");
        db.prepare("update entries set committed_at = ? where pool_id = ? and address = ?").run(e.closedAt, poolId, user);
      }
      return chainId;
    case "finished":
      if (poolId !== undefined && user) upsertEntry(db, poolId, user, "finished");
      return chainId;
    case "paid":
      if (poolId !== undefined && user) upsertEntry(db, poolId, user, "paid", String(e.data.amount ?? "0"));
      return chainId;
    case "pool_created":
    case "swept":
      return chainId;
    default:
      return undefined;
  }
}

/** Follows a market's pool contract events into the local database. Returns how many it read. */
export async function syncEvents(db: Db, market: Market): Promise<number> {
  const cursor = getMeta(db, cursorKey(market));
  const { cursor: next, events } = await market.chain.events(cursor ? { cursor } : { startLedger: market.startLedger });

  const touched = new Set<number>();
  db.exec("begin");
  try {
    for (const e of events) {
      const id = apply(db, market, e);
      if (id !== undefined) touched.add(id);
    }
    setMeta(db, cursorKey(market), next);
    db.exec("commit");
  } catch (err) {
    db.exec("rollback");
    throw err;
  }
  for (const id of touched) await refreshPool(db, market, id);
  return events.length;
}

/** Reads pages of events until one comes back short: the database then knows everything on chain. */
export async function catchUp(db: Db, market: Market): Promise<void> {
  while ((await syncEvents(db, market)) >= EVENT_PAGE);
}

import { type Chain, type ChainEvent, EVENT_PAGE } from "./chain.js";
import { type Db, getMeta, now, setMeta } from "./db.js";
import { refreshPool } from "./pools.js";

const CURSOR = "events_cursor";

function upsertEntry(db: Db, poolId: number, address: string, state: string, paid: string | null = null) {
  db.prepare(
    `insert into entries (pool_id, address, state, paid, updated_at) values (?, ?, ?, ?, ?)
     on conflict (pool_id, address) do update set state = excluded.state,
       paid = coalesce(excluded.paid, entries.paid), updated_at = excluded.updated_at`,
  ).run(poolId, address, state, paid, now());
}

function apply(db: Db, e: ChainEvent): number | undefined {
  const poolId = typeof e.topics[0] === "number" ? e.topics[0] : undefined;
  const user = typeof e.topics[1] === "string" ? e.topics[1] : undefined;
  switch (e.name) {
    case "committed":
      if (poolId !== undefined && user) {
        upsertEntry(db, poolId, user, "committed");
        db.prepare("update entries set committed_at = ? where pool_id = ? and address = ?").run(e.closedAt, poolId, user);
      }
      return poolId;
    case "finished":
      if (poolId !== undefined && user) upsertEntry(db, poolId, user, "finished");
      return poolId;
    case "paid":
      if (poolId !== undefined && user) upsertEntry(db, poolId, user, "paid", String(e.data.amount ?? "0"));
      return poolId;
    case "pool_created":
    case "swept":
      return poolId;
    default:
      return undefined;
  }
}

/** Follows the pool contract's events into the local database. Returns how many it read. */
export async function syncEvents(db: Db, chain: Chain, startLedger: number): Promise<number> {
  const cursor = getMeta(db, CURSOR);
  const { cursor: next, events } = await chain.events(cursor ? { cursor } : { startLedger });

  const touched = new Set<number>();
  db.exec("begin");
  try {
    for (const e of events) {
      const id = apply(db, e);
      if (id !== undefined) touched.add(id);
    }
    setMeta(db, CURSOR, next);
    db.exec("commit");
  } catch (err) {
    db.exec("rollback");
    throw err;
  }
  for (const id of touched) await refreshPool(db, chain, id);
  return events.length;
}

/** Reads pages of events until one comes back short: the database then knows everything on chain. */
export async function catchUp(db: Db, chain: Chain, startLedger: number): Promise<void> {
  while ((await syncEvents(db, chain, startLedger)) >= EVENT_PAGE);
}

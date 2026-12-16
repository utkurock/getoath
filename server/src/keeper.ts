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
}

// Four step pools a day, read from Apple Health on the phone; each runs 00:00–23:59 UTC.
export const TEMPLATES: Template[] = [
  { key: "5k-steps", name: "5K Steps", kind: Kind.Steps, goal: 5_000, stakeXlm: 10n },
  { key: "10k-steps", name: "10K Steps", kind: Kind.Steps, goal: 10_000, stakeXlm: 20n },
  { key: "15k-steps", name: "15K Steps", kind: Kind.Steps, goal: 15_000, stakeXlm: 30n },
  { key: "20k-steps", name: "20K Steps", kind: Kind.Steps, goal: 20_000, stakeXlm: 50n },
];

function dayKey(dayStart: number): string {
  return new Date(dayStart * 1000).toISOString().slice(0, 10);
}

/** Creates today's pools. They open at 00:00 UTC and close at 23:59 UTC, so only today's are ever on offer. */
export async function ensurePools(db: Db, chain: Chain, admin: Keypair, t = now()): Promise<void> {
  const dayStart = t - (t % DAY);
  const closesAt = dayStart + CLOSE_OFFSET;
  if (closesAt <= t) return;
  const day = dayKey(dayStart);
  for (const tpl of TEMPLATES) {
    const stake = String(tpl.stakeXlm * STROOPS);
    // The pool must be the template's own: same name, kind, goal and stake, closing today.
    const fits = "name = ? and kind = ? and goal = ? and stake = ? and closes_at = ?";
    const fitArgs = [tpl.name, tpl.kind, tpl.goal, stake, closesAt] as const;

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

    const { value } = await chain.invoke(
      admin,
      "create_pool",
      arg.str(tpl.name),
      arg.u32(tpl.kind),
      arg.u32(tpl.goal),
      arg.i128(tpl.stakeXlm * STROOPS),
      arg.u64(dayStart),
      arg.u64(closesAt),
    );
    const id = Number(value);
    db.prepare("insert into schedule (day, template, pool_id) values (?, ?, ?)").run(day, tpl.key, id);
    await refreshPool(db, chain, id);
    console.log(`keeper: created ${tpl.key} ${day} as pool ${id}`);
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

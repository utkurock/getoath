import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { ContractError, EVENT_PAGE, Kind } from "../src/chain.js";
import { openDb } from "../src/db.js";
import { catchUp } from "../src/indexer.js";
import { ensurePools, settlePools } from "../src/keeper.js";
import type { Market } from "../src/markets.js";

const DAY = 86_400;
// Wednesday 16 December 2026, 00:00 UTC.
const WEDNESDAY = Date.UTC(2026, 11, 16) / 1000;
const at = (day: number, hour = 12) => WEDNESDAY + day * DAY + hour * 3600;

/** A chain that keeps the pools it is asked to create. */
function fakeChain() {
  const pools: { name: string; kind: Kind; goal: number; stake: bigint; opens_at: bigint; closes_at: bigint }[] = [];
  return {
    pools,
    invoke: async (_signer: Keypair, method: string, ...args: xdr.ScVal[]) => {
      assert.equal(method, "create_pool");
      const [name, kind, goal, stake, opensAt, closesAt] = args.map((a) => scValToNative(a));
      pools.push({ name, kind, goal, stake: BigInt(stake), opens_at: BigInt(opensAt), closes_at: BigInt(closesAt) });
      return { hash: `tx-${pools.length}`, value: pools.length - 1 };
    },
    pool: async (id: number) => ({
      ...pools[id]!,
      settles_at: pools[id]!.closes_at + 1800n,
      fee_bps: 1000,
      committed: 0,
      finished: 0,
      swept: false,
    }),
  };
}

const xlm = (chain: unknown): Market[] => [{ asset: "XLM", chain: chain as never, startLedger: 0 }];

function scheduled(db: ReturnType<typeof openDb>) {
  return (db.prepare("select day, template from schedule order by day, pool_id").all() as { day: string; template: string }[]).map(
    (r) => `${r.day} ${r.template}`,
  );
}

test("each day the keeper opens that day's four step pools, and only that day's", async () => {
  const db = openDb(":memory:");
  const chain = fakeChain();
  const admin = Keypair.random();

  await ensurePools(db, xlm(chain), admin, at(0));
  assert.deepEqual(scheduled(db), [
    "2026-12-16 5k-steps",
    "2026-12-16 10k-steps",
    "2026-12-16 15k-steps",
    "2026-12-16 20k-steps",
  ]);
  assert.deepEqual(
    chain.pools.map((p) => [p.name, p.kind, p.goal, p.stake]),
    [
      ["5K Steps", Kind.Steps, 5_000, 100_000_000n],
      ["10K Steps", Kind.Steps, 10_000, 200_000_000n],
      ["15K Steps", Kind.Steps, 15_000, 300_000_000n],
      ["20K Steps", Kind.Steps, 20_000, 500_000_000n],
    ],
  );

  // Running again the same day creates nothing new.
  await ensurePools(db, xlm(chain), admin, at(0, 18));
  assert.equal(chain.pools.length, 4);

  // The next day brings the next four; a missed day is simply skipped.
  await ensurePools(db, xlm(chain), admin, at(1, 0) + 30);
  await ensurePools(db, xlm(chain), admin, at(3));
  assert.deepEqual(
    scheduled(db).filter((r) => r.endsWith("20k-steps")),
    ["2026-12-16 20k-steps", "2026-12-17 20k-steps", "2026-12-19 20k-steps"],
  );
});

test("a pool opens at 00:00 UTC and closes at 23:59 UTC the same day", async () => {
  const db = openDb(":memory:");
  const chain = fakeChain();
  await ensurePools(db, xlm(chain), Keypair.random(), at(0));
  for (const p of chain.pools) {
    assert.equal(p.opens_at, BigInt(at(0, 0)));
    assert.equal(p.closes_at, BigInt(at(0, 0) + DAY - 60));
  }
});

test("no pools are opened in the last minute of the day, after the close", async () => {
  const db = openDb(":memory:");
  const chain = fakeChain();
  await ensurePools(db, xlm(chain), Keypair.random(), at(0, 0) + DAY - 30);
  assert.equal(chain.pools.length, 0);
});

test("a pool created on-chain but never recorded is adopted instead of created again", async () => {
  const db = openDb(":memory:");
  const chain = fakeChain();
  const closesAt = at(0, 0) + DAY - 60;
  // The indexer already knows pool 7: an earlier run created it, then stopped before the schedule write.
  db.prepare(`insert into pools values (7, '10K Steps', ?, 10000, '200000000', ?, ?, ?, 1000, 0, 0, 0)`).run(
    Kind.Steps,
    at(0, 0),
    closesAt,
    closesAt + 1800,
  );

  await ensurePools(db, xlm(chain), Keypair.random(), at(0));
  assert.equal(chain.pools.length, 3);
  assert.equal(
    (db.prepare("select pool_id from schedule where template = '10k-steps'").get() as { pool_id: number }).pool_id,
    7,
  );
});

const indexPool = (db: ReturnType<typeof openDb>, id: number, name: string, goal: number, stake: string) => {
  const closesAt = at(0, 0) + DAY - 60;
  db.prepare(`insert into pools values (?, ?, ?, ?, ?, ?, ?, ?, 1000, 0, 0, 0)`).run(
    id,
    name,
    Kind.Steps,
    goal,
    stake,
    at(0, 0),
    closesAt,
    closesAt + 1800,
  );
};
const bookedFor = (db: ReturnType<typeof openDb>, template: string) =>
  (db.prepare("select pool_id from schedule where template = ?").get(template) as { pool_id: number } | undefined)?.pool_id;

test("a pool with the template's name but another stake is not adopted", async () => {
  const db = openDb(":memory:");
  const chain = fakeChain();
  indexPool(db, 8, "15K Steps", 15_000, "100000000");

  await ensurePools(db, xlm(chain), Keypair.random(), at(0));
  assert.equal(chain.pools.length, 4);
  assert.notEqual(bookedFor(db, "15k-steps"), 8);
});

test("a booked pool that does not fit its template is replaced by one that does", async () => {
  const db = openDb(":memory:");
  const chain = fakeChain();
  indexPool(db, 8, "15K Steps", 15_000, "100000000");
  indexPool(db, 17, "15K Steps", 15_000, "300000000");
  db.prepare("insert into schedule (day, template, pool_id) values ('2026-12-16', '15k-steps', 8)").run();

  await ensurePools(db, xlm(chain), Keypair.random(), at(0));
  assert.equal(bookedFor(db, "15k-steps"), 17);
  assert.equal(chain.pools.filter((p) => p.name === "15K Steps").length, 0);
});

test("a booked pool the indexer has not read yet is left alone", async () => {
  const db = openDb(":memory:");
  const chain = fakeChain();
  db.prepare("insert into schedule (day, template, pool_id) values ('2026-12-16', '5k-steps', 42)").run();

  await ensurePools(db, xlm(chain), Keypair.random(), at(0));
  assert.equal(bookedFor(db, "5k-steps"), 42);
  assert.equal(chain.pools.length, 3);
});

test("catching up reads event pages until a short one", async () => {
  const db = openDb(":memory:");
  const pages = [EVENT_PAGE, EVENT_PAGE, 3];
  const asked: unknown[] = [];
  const chain = {
    events: async (from: unknown) => {
      asked.push(from);
      const n = pages.shift() ?? 0;
      return { cursor: `c${asked.length}`, events: Array.from({ length: n }, () => ({ name: "noise", topics: [], data: {} })) };
    },
  };
  await catchUp(db, { asset: "XLM", chain: chain as never, startLedger: 100 });
  assert.deepEqual(asked, [{ startLedger: 100 }, { cursor: "c1" }, { cursor: "c2" }]);
});

test("with a USDC contract the keeper opens the same four pools in USDC, under their own ids", async () => {
  const db = openDb(":memory:");
  const xlmChain = fakeChain();
  const usdcChain = fakeChain();
  const markets: Market[] = [
    { asset: "XLM", chain: xlmChain as never, startLedger: 0 },
    { asset: "USDC", chain: usdcChain as never, startLedger: 0 },
  ];
  await ensurePools(db, markets, Keypair.random(), at(0));

  assert.equal(xlmChain.pools.length, 4);
  assert.deepEqual(
    usdcChain.pools.map((p) => [p.name, p.stake]),
    [
      ["5K Steps", 10_000_000n],
      ["10K Steps", 20_000_000n],
      ["15K Steps", 30_000_000n],
      ["20K Steps", 50_000_000n],
    ],
  );
  const ids = db.prepare("select template, pool_id from schedule order by pool_id").all() as { template: string; pool_id: number }[];
  assert.deepEqual(
    ids.map((r) => `${r.template} ${r.pool_id}`),
    [
      "5k-steps 0",
      "10k-steps 1",
      "15k-steps 2",
      "20k-steps 3",
      "5k-steps-usdc 1000000000",
      "10k-steps-usdc 1000000001",
      "15k-steps-usdc 1000000002",
      "20k-steps-usdc 1000000003",
    ],
  );

  // An XLM pool never stands in for a USDC template, even with the same name and stake.
  await ensurePools(db, markets, Keypair.random(), at(0, 18));
  assert.equal(usdcChain.pools.length, 4);
});

test("events of the USDC contract land under its pool ids, with a cursor of their own", async () => {
  const db = openDb(":memory:");
  const user = Keypair.random().publicKey();
  const chain = {
    contractId: "CUSDC",
    events: async () => ({
      cursor: "u1",
      events: [{ name: "committed", topics: [2, user], data: {}, ledger: 1, closedAt: 1000, txHash: "h" }],
    }),
    pool: async () => ({ name: "5K Steps", kind: Kind.Steps, goal: 5000, stake: 10_000_000n, opens_at: 0n, closes_at: 10n, settles_at: 20n, fee_bps: 1000, committed: 1, finished: 0, swept: false }),
  };
  await catchUp(db, { asset: "USDC", chain: chain as never, startLedger: 1 });
  assert.deepEqual(db.prepare("select pool_id, address, committed_at from entries").all().map((r) => ({ ...r })), [
    { pool_id: 1_000_000_002, address: user, committed_at: 1000 },
  ]);
  assert.ok(db.prepare("select 1 from pools where id = 1000000002").get());
  const cursors = db.prepare("select key, value from meta").all().map((r) => ({ ...r }));
  assert.deepEqual(cursors, [{ key: "events_cursor_usdc", value: "u1" }]);
});

/**
 * Two settled pools on a chain that pays 15 XLM a claim: finishers 0 and 1 are in pool 1, finisher 2
 * in pool 2. `fail` names the error a call answers, if any.
 */
function settled(fail: (method: string, finisher: number) => Error | undefined = () => undefined) {
  const db = openDb(":memory:");
  const closesAt = at(0, 0) + DAY - 60;
  const users = [0, 1, 2].map(() => Keypair.random().publicKey());
  const calls: string[] = [];
  const swept = new Set<number>();
  const chain = {
    invoke: async (_signer: Keypair, method: string, ...args: xdr.ScVal[]) => {
      const [pool, user] = args.map((a) => scValToNative(a)) as [number, string | undefined];
      const err = fail(method, user ? users.indexOf(user) : -1);
      if (err) throw err;
      calls.push(user ? `${method} ${pool} ${users.indexOf(user)}` : `${method} ${pool}`);
      if (method === "sweep") swept.add(pool);
      return { hash: "tx", value: 150_000_000n };
    },
    pool: async (id: number) => ({
      name: "5K Steps",
      kind: Kind.Steps,
      goal: 5_000,
      stake: 100_000_000n,
      opens_at: BigInt(at(0, 0)),
      closes_at: BigInt(closesAt),
      settles_at: BigInt(closesAt + 1800),
      fee_bps: 1000,
      committed: 3,
      finished: 2,
      swept: swept.has(id),
    }),
  };
  for (const id of [1, 2]) {
    db.prepare(`insert into pools values (?, '5K Steps', ?, 5000, '100000000', ?, ?, ?, 1000, 3, 2, 0)`).run(
      id,
      Kind.Steps,
      at(0, 0),
      closesAt,
      closesAt + 1800,
    );
  }
  const add = db.prepare("insert into entries values (?, ?, 'finished', null, 100, 100)");
  for (const [pool, user] of [[1, 0], [1, 1], [2, 2]] as const) add.run(pool, users[user]!);
  /** Every entry as "pool finisher state paid". */
  const entries = () =>
    (db.prepare("select pool_id, address, state, paid from entries order by pool_id, rowid").all() as {
      pool_id: number;
      address: string;
      state: string;
      paid: string | null;
    }[]).map((e) => `${e.pool_id} ${users.indexOf(e.address)} ${e.state} ${e.paid}`);
  const settle = () => settlePools(db, xlm(chain), Keypair.random(), at(1, 1));
  return { calls, entries, settle };
}

test("a finisher who cannot be paid holds up nobody else", async (t) => {
  t.mock.method(console, "error", () => undefined);
  let broken = true;
  const s = settled((_method, finisher) => (broken && finisher === 0 ? new Error("claim: FAILED") : undefined));

  await s.settle();
  assert.deepEqual(s.calls, ["claim 1 1", "sweep 1", "claim 2 2", "sweep 2"]);
  assert.deepEqual(s.entries(), ["1 0 finished null", "1 1 paid 150000000", "2 2 paid 150000000"]);

  // The next pass tries only the one left, and pays it once it can.
  broken = false;
  s.calls.length = 0;
  await s.settle();
  assert.deepEqual(s.calls, ["claim 1 0"]);
  assert.deepEqual(s.entries(), ["1 0 paid 150000000", "1 1 paid 150000000", "2 2 paid 150000000"]);
});

test("a pool the ledger has not settled yet waits for the next pass", async () => {
  let tried = 0;
  const s = settled(() => {
    tried++;
    return new ContractError(9, "NotSettled");
  });
  await s.settle();
  // One call a pool is enough to know.
  assert.equal(tried, 2);
  assert.deepEqual(s.entries(), ["1 0 finished null", "1 1 finished null", "2 2 finished null"]);
});

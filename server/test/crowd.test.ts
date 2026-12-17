import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { CROWD_SIZE, Crowd, DemoError, crowdKeys, finishRate, planFor, type DayPool } from "../src/crowd.js";
import { ContractError } from "../src/chain.js";
import { type Db, openDb, setMeta } from "../src/db.js";
import type { Market } from "../src/markets.js";

const DAY = 86_400;
// Wednesday 16 December 2026, 00:00 UTC.
const WEDNESDAY = Date.UTC(2026, 11, 16) / 1000;
const SEED = "test-seed";
const pools: DayPool[] = [5_000, 10_000, 15_000, 20_000].map((goal, i) => ({
  id: i,
  goal,
  opensAt: WEDNESDAY,
  closesAt: WEDNESDAY + DAY - 60,
}));

test("the crowd's wallets come from the seed", () => {
  const a = crowdKeys(SEED).map((k) => k.publicKey());
  assert.equal(a.length, CROWD_SIZE);
  assert.equal(new Set(a).size, CROWD_SIZE);
  assert.deepEqual(crowdKeys(SEED).map((k) => k.publicKey()), a);
  assert.notEqual(crowdKeys("other")[0]!.publicKey(), a[0]);
});

test("each wallet joins one of the day's pools and finishes within its hours", () => {
  for (const day of ["2026-12-16", "2026-12-17", "2026-12-18"]) {
    const rate = finishRate(SEED, day);
    assert.ok(rate >= 0.7 && rate < 0.95);
    const plans = Array.from({ length: CROWD_SIZE }, (_, i) => planFor(SEED, day, i, pools)!);
    assert.deepEqual(plans, Array.from({ length: CROWD_SIZE }, (_, i) => planFor(SEED, day, i, pools)));
    for (const p of plans) {
      assert.ok(pools.some((pool) => pool.id === p.poolId));
      assert.ok(p.commitAt >= WEDNESDAY + 300 && p.commitAt < WEDNESDAY + 300 + 19 * 3600);
      if (p.finishAt !== null) assert.ok(p.finishAt >= p.commitAt + 3600 && p.finishAt <= WEDNESDAY + DAY - 60 - 14 * 60);
    }
    // Every pool draws someone, smaller goals more.
    const joined = pools.map((pool) => plans.filter((p) => p.poolId === pool.id).length);
    assert.ok(joined.every((n) => n > 0));
    assert.ok(joined[0]! > joined[3]!);
    const finished = plans.filter((p) => p.finishAt !== null).length / CROWD_SIZE;
    assert.ok(finished > 0.55 && finished <= 1, `finished ${finished}`);
  }
  assert.equal(planFor(SEED, "2026-12-16", 0, []), null);
});

test("the crowd commits when due, then the verifier attests the planned finishers, each once", async () => {
  const db = openDb(":memory:");
  const calls: { signer: string; method: string; args: unknown[] }[] = [];
  const chain = {
    invoke: async (signer: Keypair, method: string, ...args: xdr.ScVal[]) => {
      calls.push({ signer: signer.publicKey(), method, args: args.map((a) => scValToNative(a)) });
      return { hash: "tx", value: undefined };
    },
  };
  const market: Market = { asset: "XLM", chain: chain as never, startLedger: 0 };
  const verifier = Keypair.random();
  const crowd = new Crowd(db, market, verifier, SEED);
  setMeta(db, `crowd_ready_${crowd.demo}`, String(CROWD_SIZE));
  seedDay(db);
  const plans = crowd.wallets.map((_, i) => planFor(SEED, "2026-12-16", i, pools)!);

  // Before anyone is due, nothing happens.
  await crowd.tick(WEDNESDAY + 60);
  assert.equal(calls.length, 0);

  // At noon, those due commit to their own pool, once even before the indexer sees it.
  const noon = WEDNESDAY + 12 * 3600;
  await crowd.tick(noon);
  await crowd.tick(noon + 60);
  const due = plans.flatMap((p, i) => (p.commitAt <= noon ? [i] : []));
  assert.ok(due.length > 0 && due.length < CROWD_SIZE);
  assert.deepEqual(
    calls.map((c) => [c.signer, c.method, c.args]),
    due.map((i) => [crowd.wallets[i]!.publicKey(), "commit", [crowd.wallets[i]!.publicKey(), plans[i]!.poolId]]),
  );

  // Late in the day everyone is in; the verifier attests exactly the planned finishers.
  calls.length = 0;
  for (const [i, w] of crowd.wallets.entries()) {
    db.prepare("insert into entries (pool_id, address, state, updated_at) values (?, ?, 'committed', 0)").run(plans[i]!.poolId, w.publicKey());
  }
  const late = WEDNESDAY + DAY - 60 - 10 * 60;
  await crowd.tick(late);
  await crowd.tick(late + 60);
  const finishers = plans.flatMap((p, i) => (p.finishAt !== null ? [i] : []));
  assert.deepEqual(
    calls.map((c) => [c.signer, c.method, c.args]),
    finishers.map((i) => [verifier.publicKey(), "attest", [plans[i]!.poolId, crowd.wallets[i]!.publicKey()]]),
  );
});

function seedDay(db: Db) {
  for (const [i, p] of pools.entries()) {
    db.prepare(
      `insert into pools (id, name, kind, goal, stake, opens_at, closes_at, settles_at, fee_bps, committed, finished, swept)
       values (?, 'Steps', 3, ?, '100000000', ?, ?, ?, 1000, 0, 0, 0)`,
    ).run(p.id, p.goal, p.opensAt, p.closesAt, p.closesAt + 1800);
    db.prepare("insert into schedule (day, template, pool_id) values ('2026-12-16', ?, ?)").run(
      ["5k-steps", "10k-steps", "15k-steps", "20k-steps"][i]!,
      p.id,
    );
  }
}

test("a visitor puts the demo account in a pool, and it finishes an hour later", async () => {
  const db = openDb(":memory:");
  const calls: { signer: string; method: string; args: unknown[] }[] = [];
  let reject: ContractError | null = null;
  const chain = {
    invoke: async (signer: Keypair, method: string, ...args: xdr.ScVal[]) => {
      if (reject) throw reject;
      calls.push({ signer: signer.publicKey(), method, args: args.map((a) => scValToNative(a)) });
      return { hash: "tx", value: undefined };
    },
  };
  const market: Market = { asset: "XLM", chain: chain as never, startLedger: 0 };
  const verifier = Keypair.random();
  const crowd = new Crowd(db, market, verifier, SEED);
  setMeta(db, `crowd_ready_${crowd.demo}`, String(CROWD_SIZE));
  seedDay(db);
  const noon = WEDNESDAY + 12 * 3600;
  const code = (p: Promise<unknown>) => p.then(() => null, (err: DemoError) => err.code);

  assert.equal(await code(crowd.joinDemo(1_000_000_002, noon)), "xlm_only");
  assert.equal(await code(crowd.joinDemo(2, WEDNESDAY - 60)), "not_open");
  reject = new ContractError(12, "OnePoolADay");
  assert.equal(await code(crowd.joinDemo(2, noon)), "one_pool_a_day");
  reject = null;

  assert.deepEqual(await crowd.joinDemo(2, noon), { hash: "tx" });
  assert.deepEqual(calls, [{ signer: crowd.demo, method: "commit", args: [crowd.demo, 2] }]);

  // The demo account skips its own plan and is attested an hour after it joined, once.
  db.prepare("insert into entries (pool_id, address, state, committed_at, updated_at) values (2, ?, 'committed', ?, 0)").run(crowd.demo, noon);
  const demoCalls = () => calls.filter((c) => c.args.includes(crowd.demo));
  calls.length = 0;
  await crowd.tick(noon + 1800);
  assert.deepEqual(demoCalls(), []);
  await crowd.tick(noon + 3600);
  await crowd.tick(noon + 3660);
  assert.deepEqual(demoCalls(), [{ signer: verifier.publicKey(), method: "attest", args: [2, crowd.demo] }]);
});

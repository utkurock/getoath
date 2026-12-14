import assert from "node:assert/strict";
import { test } from "node:test";
import { Kind } from "../src/chain.js";
import { type ActivityProof, checkProof, parseProof } from "../src/proof.js";

const DAY = 86_400;
const dayStart = 20_000 * DAY;
const closesAt = dayStart + DAY - 60;
const pool = { kind: Kind.RunWalk, goal: 10_000, closesAt, settlesAt: closesAt + 1800, committedAt: dayStart - 3600 };

function run(overrides: Partial<ActivityProof> = {}): ActivityProof {
  // 10 x 1 km at 5:48 / km.
  const splits = Array.from({ length: 10 }, () => ({ meters: 1000, seconds: 348 }));
  return {
    address: "GA",
    poolId: 1,
    nonce: "abcdefghijklmnop",
    startedAt: dayStart + 8 * 3600,
    endedAt: dayStart + 8 * 3600 + 3500,
    meters: 10_000,
    steps: 9_000,
    splits,
    motion: { automotiveSeconds: 0, cyclingSeconds: 0 },
    ...overrides,
  };
}

const at = dayStart + 12 * 3600;

test("accepts a plausible 10K", () => {
  assert.deepEqual(checkProof(run(), pool, at), { ok: true });
});

test("rejects short distance and activity outside the pool day", () => {
  assert.deepEqual(checkProof(run({ meters: 9_000, splits: [{ meters: 9000, seconds: 3000 }] }), pool, at), {
    ok: false,
    reason: "goal_not_met",
  });
  assert.equal(checkProof(run({ startedAt: dayStart - 10 }), pool, at).ok, false);
  assert.equal(checkProof(run({ endedAt: closesAt + 10 }), pool, closesAt + 20).ok, false);
  assert.deepEqual(checkProof(run(), pool, closesAt + 1800), { ok: false, reason: "proof_window_closed" });
});

test("rejects vehicle speeds and vehicle motion", () => {
  const fast = run({ splits: Array.from({ length: 10 }, () => ({ meters: 1000, seconds: 100 })) });
  assert.deepEqual(checkProof(fast, pool, at), { ok: false, reason: "pace" });
  assert.deepEqual(checkProof(run({ motion: { automotiveSeconds: 600, cyclingSeconds: 0 } }), pool, at), {
    ok: false,
    reason: "vehicle_motion",
  });
});

test("walk pools reject running pace, run pools reject walking pace", () => {
  const walkPool = { ...pool, kind: Kind.Walk, goal: 5_000 };
  assert.deepEqual(checkProof(run(), walkPool, at), { ok: false, reason: "pace" });
  const walk = run({ splits: Array.from({ length: 10 }, () => ({ meters: 1000, seconds: 700 })), endedAt: dayStart + 8 * 3600 + 7100 });
  assert.deepEqual(checkProof(walk, { ...pool, kind: Kind.Run }, at), { ok: false, reason: "pace" });
  assert.deepEqual(checkProof(walk, walkPool, at), { ok: true });
});

test("only activity after the commit counts", () => {
  const late = { ...pool, committedAt: dayStart + 9 * 3600 };
  assert.deepEqual(checkProof(run(), late, at), { ok: false, reason: "before_commit" });
  assert.deepEqual(checkProof(run({ startedAt: dayStart + 9 * 3600, endedAt: dayStart + 10 * 3600 }), late, at), { ok: true });
});

test("splits must add up", () => {
  assert.deepEqual(checkProof(run({ meters: 12_000 }), pool, at), { ok: false, reason: "splits_mismatch" });
});

test("step pools count steps with a cadence limit", () => {
  const steps = { ...pool, kind: Kind.Steps, goal: 15_000 };
  const day = run({ steps: 16_000, meters: 11_000, splits: [], startedAt: dayStart, endedAt: dayStart + 10 * 3600 });
  assert.deepEqual(checkProof(day, steps, at), { ok: true });
  assert.deepEqual(checkProof({ ...day, endedAt: dayStart + 3000 }, steps, at), { ok: false, reason: "cadence" });
  const commute = { ...day, motion: { automotiveSeconds: 3600, cyclingSeconds: 0 } };
  assert.deepEqual(checkProof(commute, steps, at), { ok: true });
});

test("parseProof rejects malformed input", () => {
  assert.ok(parseProof(run()));
  assert.equal(parseProof({ ...run(), meters: -1 }), null);
  assert.equal(parseProof({ ...run(), nonce: "short" }), null);
  assert.equal(parseProof({ ...run(), splits: [{ meters: 10, seconds: 0 }] }), null);
  assert.equal(parseProof({ ...run(), motion: null }), null);
  assert.equal(parseProof("nope"), null);
});

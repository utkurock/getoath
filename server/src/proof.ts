import { Kind } from "./chain.js";

export interface Split {
  meters: number;
  seconds: number;
}

/** Summary of one activity, signed by the phone. The route itself never leaves the phone. */
export interface ActivityProof {
  address: string;
  poolId: number;
  nonce: string;
  startedAt: number;
  endedAt: number;
  meters: number;
  steps: number;
  splits: Split[];
  motion: { automotiveSeconds: number; cyclingSeconds: number };
}

export interface PoolRules {
  kind: Kind;
  goal: number;
  closesAt: number;
  settlesAt: number;
  // When the account committed; only activity after it counts.
  committedAt: number;
}

export type Verdict = { ok: true } | { ok: false; reason: string };

const DAY = 86_400;
const MAX_SPLITS = 500;

/** Speed limits in m/s: average over the activity, and fastest single split. */
const SPEED: Record<Exclude<Kind, Kind.Steps>, { minAvg: number; maxAvg: number; maxSplit: number }> = {
  [Kind.Walk]: { minAvg: 0.3, maxAvg: 2.5, maxSplit: 3.2 },
  [Kind.Run]: { minAvg: 1.9, maxAvg: 6.2, maxSplit: 6.7 },
  [Kind.RunWalk]: { minAvg: 0.3, maxAvg: 6.2, maxSplit: 6.7 },
};
const MAX_CADENCE = 3.6; // steps per second
const MAX_STRIDE = 2.6; // meters per step, when both are reported

const isInt = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const isNum = (v: unknown, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;

export function parseProof(value: unknown): ActivityProof | null {
  if (typeof value !== "object" || value === null) return null;
  const p = value as Record<string, unknown>;
  const motion = p.motion as Record<string, unknown> | undefined;
  if (
    typeof p.address !== "string" ||
    !isInt(p.poolId, 2 ** 32 - 1) ||
    typeof p.nonce !== "string" ||
    !/^[A-Za-z0-9_-]{16,64}$/.test(p.nonce) ||
    !isInt(p.startedAt) ||
    !isInt(p.endedAt) ||
    !isNum(p.meters, 500_000) ||
    !isInt(p.steps, 1_000_000) ||
    !Array.isArray(p.splits) ||
    p.splits.length > MAX_SPLITS ||
    typeof motion !== "object" ||
    motion === null ||
    !isNum(motion.automotiveSeconds, DAY) ||
    !isNum(motion.cyclingSeconds, DAY)
  ) {
    return null;
  }
  const splits: Split[] = [];
  for (const s of p.splits as unknown[]) {
    const split = s as Record<string, unknown> | null;
    if (!split || !isNum(split.meters, 50_000) || !isNum(split.seconds, DAY) || split.seconds === 0) return null;
    splits.push({ meters: split.meters, seconds: split.seconds });
  }
  return {
    address: p.address,
    poolId: p.poolId,
    nonce: p.nonce,
    startedAt: p.startedAt,
    endedAt: p.endedAt,
    meters: p.meters,
    steps: p.steps,
    splits,
    motion: { automotiveSeconds: motion.automotiveSeconds, cyclingSeconds: motion.cyclingSeconds },
  };
}

/** Decides whether an activity meets a pool's goal and looks like a human on foot. */
export function checkProof(p: ActivityProof, pool: PoolRules, now: number): Verdict {
  const dayStart = pool.closesAt - (pool.closesAt % DAY);
  const earliest = Math.max(dayStart, pool.committedAt);
  const duration = p.endedAt - p.startedAt;

  if (now >= pool.settlesAt) return { ok: false, reason: "proof_window_closed" };
  if (duration <= 0) return { ok: false, reason: "bad_time_range" };
  if (p.endedAt > pool.closesAt) return { ok: false, reason: "outside_pool_day" };
  if (p.startedAt < earliest) return { ok: false, reason: dayStart >= pool.committedAt ? "outside_pool_day" : "before_commit" };
  if (p.endedAt > now + 60) return { ok: false, reason: "ends_in_future" };

  if (p.steps > 0 && p.steps / duration > MAX_CADENCE) return { ok: false, reason: "cadence" };
  if (p.steps > 0 && p.meters > 0 && p.meters / p.steps > MAX_STRIDE) return { ok: false, reason: "stride" };

  if (pool.kind === Kind.Steps) {
    return p.steps >= pool.goal ? { ok: true } : { ok: false, reason: "goal_not_met" };
  }

  if (p.meters < pool.goal) return { ok: false, reason: "goal_not_met" };

  // Step pools cover the whole day, so time in vehicles only matters while recording a distance.
  const vehicle = p.motion.automotiveSeconds + p.motion.cyclingSeconds;
  if (vehicle > Math.max(60, duration * 0.02)) return { ok: false, reason: "vehicle_motion" };

  if (p.splits.length === 0) return { ok: false, reason: "no_splits" };

  const splitMeters = p.splits.reduce((sum, s) => sum + s.meters, 0);
  const splitSeconds = p.splits.reduce((sum, s) => sum + s.seconds, 0);
  if (Math.abs(splitMeters - p.meters) > Math.max(20, p.meters * 0.02)) return { ok: false, reason: "splits_mismatch" };
  if (splitSeconds > duration + 5) return { ok: false, reason: "splits_mismatch" };

  const limits = SPEED[pool.kind];
  const avg = p.meters / splitSeconds;
  if (avg < limits.minAvg || avg > limits.maxAvg) return { ok: false, reason: "pace" };
  if (p.splits.some((s) => s.meters / s.seconds > limits.maxSplit)) return { ok: false, reason: "pace" };

  return { ok: true };
}

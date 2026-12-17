import type { Entry, Live } from "../../lib/api";
import library from "./routes.json";

/**
 * The demo account's walks. Its pools, stakes and payouts are real testnet data; the walks are
 * made up here, because a real user's route never leaves their phone. Each comes from a library of
 * walking loops around Istanbul (OpenStreetMap foot routes) and depends only on the pool, so every
 * visitor sees the same day.
 */
export interface Route {
  name: string;
  meters: number;
  /** [lat, lng] */
  points: [number, number][];
}

export interface Walk {
  route: Route;
  startedAt: number;
  seconds: number;
  /** The day's steps, from Apple Health on a real phone. */
  steps: number;
  /** Seconds for each kilometer; the last one may be partial. */
  splits: { meters: number; seconds: number }[];
}

const ROUTES = library as Route[];
const DAY = 86_400;
const HOUR = 3_600;
/** Istanbul is UTC+3 all year. */
const LOCAL = 3 * HOUR;

/** mulberry32, seeded with a FNV-1a hash of the key. */
function random(key: string): () => number {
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

/** The day's walk, or null while the day is still young and nothing is recorded yet. */
export function walkOf(entry: Entry, now: number): Walk | null {
  const { pool } = entry;
  const r = random(`oath-demo:${pool.id}`);
  const between = (lo: number, hi: number) => lo + r() * (hi - lo);

  const kept = entry.state !== "committed";
  const over = now >= pool.closesAt;
  const dayShare = Math.min(1, Math.max(0, (now - pool.opensAt) / (pool.closesAt - pool.opensAt)));
  const steps = Math.round(
    kept ? pool.goal * between(1.03, 1.32) : over ? pool.goal * between(0.48, 0.93) : pool.goal * dayShare * between(0.55, 0.9),
  );
  if (!kept && !over && dayShare < 0.35) return null;

  // About three quarters of a stride per step; the walk is most, not all, of the day's steps.
  const target = steps * 0.76 * between(0.6, 0.85);
  const nearest = [...ROUTES].sort((a, b) => Math.abs(a.meters - target) - Math.abs(b.meters - target));
  const route = nearest[r() < 0.7 ? 0 : 1]!;

  const pace = between(560, 700); // seconds per kilometer
  const splits: Walk["splits"] = [];
  for (let done = 0; done < route.meters; done += 1000) {
    const meters = Math.min(1000, route.meters - done);
    splits.push({ meters, seconds: (meters / 1000) * pace * between(0.94, 1.06) });
  }
  const seconds = splits.reduce((sum, s) => sum + s.seconds, 0);

  // Out between 07:00 and 19:00 in Istanbul, after joining the pool and before it closes.
  const dayStart = pool.closesAt - (pool.closesAt % DAY);
  let startedAt = dayStart - LOCAL + Math.round(between(7, 19) * HOUR);
  if (entry.committedAt && startedAt < entry.committedAt) startedAt = entry.committedAt + Math.round(between(600, 3600));
  startedAt = Math.min(startedAt, pool.closesAt - Math.ceil(seconds) - 600, now - Math.ceil(seconds));
  return { route, startedAt, seconds, steps, splits };
}

/** "Morning walk", "Afternoon walk" or "Evening walk", by Istanbul time. */
export function walkTitle(startedAt: number): string {
  const hour = Math.floor(((startedAt + LOCAL) % DAY) / HOUR);
  return hour < 12 ? "Morning walk" : hour < 17 ? "Afternoon walk" : "Evening walk";
}

export function istanbulTime(unix: number): string {
  return new Date(unix * 1000).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  });
}

export function duration(seconds: number): string {
  const h = Math.floor(seconds / HOUR);
  const m = Math.floor((seconds % HOUR) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(Math.floor(seconds % 60)).padStart(2, "0")}s`;
}

export function pace(secondsPerKm: number): string {
  const s = Math.round(secondsPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The demo account's progress in its open pools, as a linked phone would report it. */
export function simulatedLive(entries: Entry[], now: number): Live {
  const progress = entries
    .filter((e) => e.pool.status === "open" || e.pool.status === "proving")
    .map((e) => {
      const steps = walkOf(e, now)?.steps ?? 0;
      return { poolId: e.poolId, steps, meters: Math.round(steps * 0.76), updatedAt: now };
    });
  return { device: null, progress, lastProofAt: null };
}

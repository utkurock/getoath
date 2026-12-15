import type { ReactNode } from "react";
import { Link } from "react-router";
import { type Entry, type Live, type Pool, api } from "../../lib/api";
import { clock, goalBadge, goalText, xlmShort } from "../../lib/format";
import { nextClose, useNow, usePoll } from "../../lib/hooks";
import { useWallet } from "../../lib/wallet";

export function usePools() {
  return usePoll(() => api.pools().then((r) => r.pools), 15_000, []);
}

export function useAccount() {
  const { address } = useWallet();
  return usePoll(address ? () => api.account(address) : null, 15_000, [address]);
}

export function useLive() {
  const { address, session, setSession } = useWallet();
  return usePoll(
    address && session
      ? () =>
          api.live(address, session).catch((err) => {
            if (err?.status === 401) setSession(null);
            throw err;
          })
      : null,
    10_000,
    [address, session],
  );
}

/** Share of the goal reached, from the phone's live progress. */
export function progressOf(pool: Pool, live: Live | null): { value: number; ratio: number } | null {
  const p = live?.progress.find((x) => x.poolId === pool.id);
  if (!p) return null;
  const value = pool.kind === "steps" ? p.steps : p.meters;
  return { value, ratio: Math.min(value / pool.goal, 1) };
}

export function PageHead({ title, actions }: { title: string; actions?: ReactNode }) {
  const now = useNow();
  return (
    <div className="page-head">
      <div>
        <div className="mono muted">Pools close at 23:59 UTC · {clock(nextClose(now) - now)} left</div>
        <h1 className="display">{title}</h1>
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function dayLabel(closesAt: number, now: number): string {
  const day = (t: number) => Math.floor(t / 86_400);
  const diff = day(closesAt) - day(now);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return new Date(closesAt * 1000).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** A pool as on the phone: a badge slab with the distance, orange once you're in. */
export function PoolCard({ pool, entry, live }: { pool: Pool; entry?: Entry; live: Live | null }) {
  const now = useNow();
  const day = dayLabel(pool.closesAt, now);
  const progress = progressOf(pool, live);
  return (
    <Link className={entry ? "pool-card in" : "pool-card"} to={`/app/pools/${pool.id}`}>
      <div className="badge">
        <span className="display">{goalBadge(pool.kind, pool.goal)}</span>
        <span className="mono">{goalText(pool.kind, pool.goal)}</span>
      </div>
      <div className="info">
        <div className="title">
          <span className="display">{pool.name}</span>
          <span className="mono strong">{xlmShort(pool.stake)} XLM</span>
        </div>
        <span className="mono muted">
          {day === "Today" ? `${pool.committed} in · pot ${xlmShort(pool.pot)} XLM` : day}
        </span>
        {entry && (
          <span className="tag">
            {entry.state === "committed" ? `You're in${progress ? ` · ${Math.floor(progress.ratio * 100)}%` : ""}` : "Finished"}
          </span>
        )}
      </div>
    </Link>
  );
}

/** Open and upcoming pools, soonest first. */
export function openPools(pools: Pool[]): Pool[] {
  return pools.filter((p) => p.status === "open" || p.status === "upcoming").sort((a, b) => a.closesAt - b.closesAt);
}

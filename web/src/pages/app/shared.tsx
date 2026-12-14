import type { ReactNode } from "react";
import { Link } from "react-router";
import { type Entry, type Live, type Pool, api } from "../../lib/api";
import { KIND_LABEL, clock, goalText, xlmShort } from "../../lib/format";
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

export function PoolsTable({
  pools,
  entries,
  live,
  title = "Open pools",
}: {
  pools: Pool[];
  entries: Entry[];
  live: Live | null;
  title?: string;
}) {
  const now = useNow();
  const open = pools.filter((p) => p.status === "open" || p.status === "upcoming");
  return (
    <section className="table-panel">
      <header>
        <h2 className="display">{title}</h2>
        <span className="mono muted">
          {open.length} pools · all close 23:59 UTC
        </span>
      </header>
      <div className="table-scroll">
        <table className="pools">
          <thead>
            <tr>
              <th>Pool</th>
              <th className="hide-sm">Day</th>
              <th className="hide-sm">Goal</th>
              <th className="num">Stake</th>
              <th className="num hide-sm">Committed</th>
              <th className="num hide-sm">Pot</th>
              <th className="num">Status</th>
            </tr>
          </thead>
          <tbody>
            {open.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  No open pools right now. New pools open every day.
                </td>
              </tr>
            )}
            {open.map((pool) => {
              const entry = entries.find((e) => e.poolId === pool.id);
              const progress = progressOf(pool, live);
              return (
                <tr key={pool.id}>
                  <td className="name">
                    <Link to={`/app/pools/${pool.id}`} style={{ textDecoration: "none" }}>
                      {pool.name}
                    </Link>
                    <div className="mono muted show-sm">{dayLabel(pool.closesAt, now)}</div>
                  </td>
                  <td className="hide-sm">{dayLabel(pool.closesAt, now)}</td>
                  <td className="hide-sm">
                    {KIND_LABEL[pool.kind]} · {goalText(pool.kind, pool.goal)}
                  </td>
                  <td className="num">{xlmShort(pool.stake)} XLM</td>
                  <td className="num hide-sm">{pool.committed}</td>
                  <td className="num hide-sm">{xlmShort(pool.pot)} XLM</td>
                  <td className="num">
                    {entry ? (
                      <span className="tag">
                        {entry.state === "committed"
                          ? `You're in${progress ? ` · ${Math.floor(progress.ratio * 100)}%` : ""}`
                          : "Finished"}
                      </span>
                    ) : (
                      <Link className="link" to={`/app/pools/${pool.id}`}>
                        Commit
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

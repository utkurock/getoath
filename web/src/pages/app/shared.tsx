import type { ReactNode } from "react";
import { Link } from "react-router";
import { AssetIcon } from "../../components/AssetIcon";
import { type Asset, type Entry, type Live, type Pool, api } from "../../lib/api";
import { goalBadge, goalText, moneyShort } from "../../lib/format";
import { useNow, usePoll } from "../../lib/hooks";
import { demoHistory } from "../../lib/demo";
import { useWallet } from "../../lib/wallet";
import { simulatedLive } from "./walks";

export function usePools() {
  return usePoll(() => api.pools().then((r) => r.pools), 15_000, []);
}

/** The account's oaths; the demo account's start with its simulated first two weeks. */
export function useAccount() {
  const { address, demo } = useWallet();
  const polled = usePoll(address ? () => api.account(address) : null, 15_000, [address]);
  if (!demo || !polled.data) return polled;
  return { ...polled, data: { ...polled.data, entries: [...polled.data.entries, ...demoHistory(polled.data.address)] } };
}

/** The linked phone's live progress; the demo account's is simulated from its walks. */
export function useLive(entries: Entry[] = []) {
  const { address, session, setSession, demo } = useWallet();
  const polled = usePoll(
    address && session && !demo
      ? () =>
          api.live(address, session).catch((err) => {
            if (err?.status === 401) setSession(null);
            throw err;
          })
      : null,
    10_000,
    [address, session, demo],
  );
  return demo ? { ...polled, data: simulatedLive(entries, Math.floor(Date.now() / 1000)) } : polled;
}

/** Share of the goal reached, from the phone's live progress. */
export function progressOf(pool: Pool, live: Live | null): { value: number; ratio: number } | null {
  const p = live?.progress.find((x) => x.poolId === pool.id);
  if (!p) return null;
  const value = pool.kind === "steps" ? p.steps : p.meters;
  return { value, ratio: Math.min(value / pool.goal, 1) };
}

export function PageHead({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <h1 className="display">{title}</h1>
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
          <span className="mono strong stake">
            <AssetIcon asset={pool.asset} size={20} />
            {moneyShort(pool.stake)} {pool.asset}
          </span>
        </div>
        <span className="mono muted">
          {day === "Today" ? `${pool.committed} in · pot ${moneyShort(pool.pot)} ${pool.asset}` : day}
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

/** Pools split by what they stake, XLM first, each from the smallest goal up. */
export function byAsset(pools: Pool[]): { asset: Asset; pools: Pool[] }[] {
  return (["XLM", "USDC"] as const)
    .map((asset) => ({ asset, pools: pools.filter((p) => p.asset === asset).sort((a, b) => a.closesAt - b.closesAt || a.goal - b.goal) }))
    .filter((group) => group.pools.length > 0);
}

/** A group's heading: the asset's mark and name, and what its pools hold. */
export function AssetHead({ asset, pools }: { asset: Asset; pools: Pool[] }) {
  const entrants = pools.reduce((n, p) => n + p.committed, 0);
  const pot = pools.reduce((sum, p) => sum + BigInt(p.pot), 0n);
  return (
    <div className="asset-head">
      <AssetIcon asset={asset} size={26} />
      <h2 className="display">{asset} pools</h2>
      <span className="mono muted">
        {pools.length} pools · {entrants} in · {moneyShort(pot)} {asset} in pots
      </span>
    </div>
  );
}

/** Open and upcoming pools, soonest first. */
export function openPools(pools: Pool[]): Pool[] {
  return pools.filter((p) => p.status === "open" || p.status === "upcoming").sort((a, b) => a.closesAt - b.closesAt);
}

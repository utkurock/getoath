import { Link } from "react-router";
import { SiteFooter, SiteNav } from "../../components/Site";
import { Topo } from "../../components/Topo";
import { type Entry, api } from "../../lib/api";
import { config } from "../../lib/config";
import { money, moneyShort, shortAddress } from "../../lib/format";
import { useNow, usePoll } from "../../lib/hooks";
import { balances, transfers } from "../../lib/stellar";
import { ActivityList, activityOf } from "../app/activity";
import "../app/app.css";
import { RouteMap } from "./RouteMap";
import { type Walk, duration, istanbulTime, pace, walkOf, walkTitle } from "./walks";
import "./demo.css";

/**
 * A sample account anyone can look at without a wallet or an iPhone: one of the testnet crowd's
 * wallets, with its real pools, stakes and payouts, and the walks behind them drawn like a
 * running app's feed.
 */
export default function Demo() {
  const now = useNow();
  const demo = usePoll(() => api.demo(), 600_000, []);
  const address = demo.data?.address ?? null;
  const account = usePoll(address ? () => api.account(address) : null, 30_000, [address]);
  const moves = usePoll(address ? () => transfers(address) : null, 60_000, [address]);
  const balance = usePoll(address ? () => balances(address) : null, 60_000, [address]);

  const entries = account.data?.entries ?? [];
  const walks = entries.map((entry) => ({ entry, walk: walkOf(entry, now) }));
  const kept = entries.filter((e) => e.result === "kept").length;
  const burned = entries.filter((e) => e.result === "burned").length;
  const xlm = entries.filter((e) => e.pool.asset === "XLM");
  const won = xlm.reduce((sum, e) => sum + (e.paid ? BigInt(e.paid) - BigInt(e.pool.stake) : 0n), 0n);
  const lost = xlm.reduce((sum, e) => sum + (e.result === "burned" ? BigInt(e.pool.stake) : 0n), 0n);
  const walkedKm = walks.reduce((sum, w) => sum + (w.walk?.route.meters ?? 0), 0) / 1000;

  return (
    <div className="demo page-in">
      <header className="demo-hero dark">
        <Topo seed={11} opacity={0.12} />
        <SiteNav />
        <div className="wrap demo-hero-body">
          <div className="mono signal">Sample account · Stellar testnet</div>
          <h1 className="display">
            Deniz <span className="signal">keeps oaths</span>
          </h1>
          <p className="mono muted" style={{ margin: 0 }}>
            Kadıköy, Istanbul ·{" "}
            {address ? (
              <a className="link" href={`${config.explorer}/account/${address}`} target="_blank" rel="noreferrer">
                {shortAddress(address)} on Stellar Expert
              </a>
            ) : (
              "—"
            )}
          </p>
          <div className="demo-stats">
            <Stat label="Oaths" value={String(entries.length)} />
            <Stat label="Kept" value={String(kept)} signal />
            <Stat label="Burned" value={String(burned)} />
            <Stat label="Won · XLM" value={`+${money(won, 0)}`} signal />
            <Stat label="Burned · XLM" value={`${lost > 0n ? "−" : ""}${money(lost, 0)}`} />
            <Stat label="Walked · km" value={walkedKm.toFixed(1)} />
            <Stat label="Balance · XLM" value={balance.data ? money(balance.data.XLM, 0) : "—"} />
          </div>
        </div>
      </header>

      <main className="wrap demo-body">
        <p className="notice demo-note">
          Deniz is one of 80 testnet wallets that keep the pools busy. Every pool, stake and payout below is a real
          testnet transaction; the walks, maps and step counts are simulated, because a real user's route never leaves
          their phone.
        </p>

        {demo.error && !address && <p className="notice error">The sample account is not running on this server.</p>}

        <div className="demo-grid">
          <section aria-label="Walks">
            <div className="activity-head">
              <h2 className="display">Walks</h2>
              <span className="mono muted">One pool a day</span>
            </div>
            {address && account.data && entries.length === 0 && (
              <p className="muted">Deniz joins a pool later today. The first walk shows up here once it is underway.</p>
            )}
            <div className="walk-feed">
              {walks.map(({ entry, walk }) => (
                <WalkCard key={entry.poolId} entry={entry} walk={walk} />
              ))}
            </div>
          </section>

          <aside aria-label="Account activity" className="demo-side">
            <div className="activity-head">
              <h2 className="display">Activity</h2>
              {address && (
                <a className="mono link" href={`${config.explorer}/account/${address}`} target="_blank" rel="noreferrer">
                  Explorer →
                </a>
              )}
            </div>
            <ActivityList items={activityOf(entries, moves.data ?? []).slice(0, 30)} />
          </aside>
        </div>
      </main>

      <footer className="demo-footer dark">
        <div className="wrap">
          <SiteFooter />
        </div>
      </footer>
    </div>
  );
}

function WalkCard({ entry, walk }: { entry: Entry; walk: Walk | null }) {
  const { pool } = entry;
  const result =
    entry.result === "kept" ? (
      <span className="tag">{entry.paid ? "Kept" : "Finished"}</span>
    ) : entry.result === "burned" ? (
      <span className="signal mono">Burned</span>
    ) : (
      <span className="mono muted">Today</span>
    );

  return (
    <article className="walk-card">
      <header>
        <span className="walk-avatar display">D</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b>{walk ? walkTitle(walk.startedAt) : "Getting going"}</b>
          <span className="mono muted">
            {walk ? `${istanbulTime(walk.startedAt)} · ${walk.route.name}` : `${pool.name} · in progress`}
          </span>
        </span>
        {result}
      </header>

      {walk && (
        <>
          <div className="walk-stats">
            <Stat label="Distance" value={`${(walk.route.meters / 1000).toFixed(2)} km`} />
            <Stat label="Time" value={duration(walk.seconds)} />
            <Stat label="Pace" value={`${pace((walk.seconds / walk.route.meters) * 1000)} /km`} />
            <Stat label={`Steps · goal ${(pool.goal / 1000).toFixed(0)}K`} value={walk.steps.toLocaleString("en-US")} signal={walk.steps >= pool.goal} />
          </div>
          <RouteMap points={walk.route.points} />
          <Splits splits={walk.splits} />
        </>
      )}

      <footer className="mono">
        <Link className="link" to={`/app/pools/${pool.id}`}>
          {pool.name}
        </Link>
        <span>
          Stake {moneyShort(pool.stake)} {pool.asset}
        </span>
        <span>
          {pool.finished} / {pool.committed} finished
        </span>
        <span className={entry.paid ? "signal" : undefined}>
          {entry.paid ? `Paid ${money(entry.paid)} ${pool.asset}` : entry.result === "burned" ? "Stake burned" : "Settles after 23:59 UTC"}
        </span>
      </footer>
    </article>
  );
}

/** Pace per kilometer as bars: the faster the kilometer, the taller its bar. */
function Splits({ splits }: { splits: Walk["splits"] }) {
  const paces = splits.map((s) => (s.seconds / s.meters) * 1000);
  const fastest = Math.min(...paces);
  const slowest = Math.max(...paces);
  return (
    <div className="walk-splits" aria-label="Pace per kilometer">
      {paces.map((p, i) => (
        <span key={i} title={`km ${i + 1}: ${pace(p)} /km`} style={{ height: `${40 + (60 * (slowest - p)) / Math.max(1, slowest - fastest)}%` }} />
      ))}
    </div>
  );
}

function Stat({ label, value, signal = false }: { label: string; value: string; signal?: boolean }) {
  return (
    <div>
      <div className={signal ? "display signal" : "display"}>{value}</div>
      <div className="mono muted">{label}</div>
    </div>
  );
}

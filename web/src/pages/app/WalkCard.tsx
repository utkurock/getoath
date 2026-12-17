import { Link } from "react-router";
import type { Entry } from "../../lib/api";
import { money, moneyShort } from "../../lib/format";
import { RouteMap } from "./RouteMap";
import { type Walk, duration, istanbulTime, pace, walkOf, walkTitle } from "./walks";
import "./walk.css";

/**
 * One day of the demo account as a running app shows it: the walk's map, distance, time, pace,
 * steps and splits, with the pool it counted for. Loaded only in demo mode, with the map library.
 */
export default function WalkCard({ entry, now, linked = true }: { entry: Entry; now: number; linked?: boolean }) {
  const { pool } = entry;
  const walk = walkOf(entry, now);
  const result =
    entry.result === "kept" ? (
      <span className="tag">{entry.paid ? "Kept" : "Finished"}</span>
    ) : entry.result === "burned" ? (
      <span className="loss mono">Burned</span>
    ) : (
      <span className="mono muted">Today</span>
    );

  const body = (
    <>
      <header>
        <span className="walk-avatar display">{walk ? "↗" : "…"}</span>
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
        <span>
          {pool.name}
          {entry.simulated && " · simulated"}
        </span>
        <span>
          Stake {moneyShort(pool.stake)} {pool.asset}
        </span>
        <span>
          {pool.finished} / {pool.committed} finished
        </span>
        <span className={entry.paid ? "gain" : entry.result === "burned" ? "loss" : undefined}>
          {entry.paid ? `Paid ${money(entry.paid)} ${pool.asset}` : entry.result === "burned" ? "Stake burned" : "Settles after 23:59 UTC"}
        </span>
        {linked && <span className="walk-more">Who was in →</span>}
      </footer>
    </>
  );
  // On a list each card opens its day; on the day's own page it stays put.
  return linked ? (
    <Link className="walk-card linked" to={`/app/history/${entry.poolId}`}>
      {body}
    </Link>
  ) : (
    <article className="walk-card">{body}</article>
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

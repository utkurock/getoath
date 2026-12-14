import { Link } from "react-router";
import { Topo } from "../../components/Topo";
import { Track } from "../../components/Track";
import type { Entry, Live } from "../../lib/api";
import { ago, clock, km, xlm, xlmShort } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { PageHead, PoolsTable, progressOf, useAccount, useLive, usePools } from "./shared";

export function Today() {
  const now = useNow();
  const pools = usePools();
  const account = useAccount();
  const live = useLive();

  const entries = account.data?.entries ?? [];
  const active = entries.find((e) => e.pool.status === "open" || e.pool.status === "proving");
  const lastSettled = entries.find((e) => e.pool.status === "settled" && now - e.pool.settlesAt < 2 * 86_400);
  const linked = account.data?.linked ?? false;
  const synced = live.data?.device?.lastSeen;

  return (
    <>
      <PageHead
        title="Today"
        actions={
          <>
            <span className="chip mono">
              <span className="dot" />
              {linked ? (synced ? `iPhone linked · synced ${ago(synced)}` : "iPhone linked") : "No phone linked"}
            </span>
            <Link className="btn" to="/app/pools">
              Commit to a pool
            </Link>
          </>
        }
      />

      <div className="today-grid">
        {active ? <OathCard entry={active} live={live.data} now={now} /> : <NoOath />}
        <DataSource linked={linked} live={live.data} paired={Boolean(live.data)} />
      </div>

      {lastSettled && <LastResult entry={lastSettled} />}

      <PoolsTable pools={pools.data ?? []} entries={entries} live={live.data} />
    </>
  );
}

function OathCard({ entry, live, now }: { entry: Entry; live: Live | null; now: number }) {
  const { pool } = entry;
  const progress = progressOf(pool, live);
  const done = entry.state !== "committed";
  const ratio = done ? 1 : (progress?.ratio ?? 0);
  const steps = pool.kind === "steps";
  const value = progress?.value ?? (done ? pool.goal : 0);
  const toGo = Math.max(pool.goal - value, 0);

  return (
    <section className="oath-card dark" aria-label="Your oath today">
      <div className="top">
        <span className="mono muted">
          Your oath · {pool.name} · {xlmShort(pool.stake)} XLM staked
        </span>
        <span className="mono signal">
          <span className="dot" /> {done ? "Oath kept" : progress ? "Live from iPhone" : "Waiting for iPhone"}
        </span>
      </div>
      <div className="body">
        <Track progress={ratio}>
          <div className="display" style={{ fontSize: 64 }}>
            {steps ? value.toLocaleString("en-US") : km(value)}
          </div>
          <div className="mono">
            {steps ? "steps" : "km"} of {steps ? pool.goal.toLocaleString("en-US") : km(pool.goal)}
          </div>
        </Track>
        <div className="route-note">
          <Topo seed={5} opacity={0.25} />
          <div style={{ position: "relative" }}>
            <div className="mono muted">Route</div>
            <div className="display" style={{ fontSize: 28 }}>
              Stays on your phone
            </div>
          </div>
        </div>
      </div>
      <div className="stats">
        <div>
          <div className="display">{clock(pool.closesAt - now)}</div>
          <div className="mono muted">Left today</div>
        </div>
        <div>
          <div className="display">{steps ? toGo.toLocaleString("en-US") : `${km(toGo)} km`}</div>
          <div className="mono muted">To go</div>
        </div>
        <div>
          <div className="display">
            {pool.finished} / {pool.committed}
          </div>
          <div className="mono muted">Finished so far</div>
        </div>
        <div>
          <div className="display">{xlmShort(pool.pot)} XLM</div>
          <div className="mono muted">In the pot</div>
        </div>
      </div>
    </section>
  );
}

function NoOath() {
  return (
    <section className="oath-card dark" style={{ position: "relative", overflow: "hidden" }}>
      <Topo seed={6} />
      <div style={{ position: "relative", padding: "24px 0" }}>
        <div className="mono muted">Your oath</div>
        <h2 className="display" style={{ fontSize: 64, margin: "12px 0" }}>
          Nothing on the line.
        </h2>
        <p style={{ maxWidth: 420 }}>Pick a pool, stake XLM, and move before 23:59 UTC.</p>
        <Link className="btn light" to="/app/pools">
          See today's pools
        </Link>
      </div>
    </section>
  );
}

function DataSource({ linked, live, paired }: { linked: boolean; live: Live | null; paired: boolean }) {
  return (
    <section className="panel">
      <div className="mono muted">Data source</div>
      <h2 className="display">{linked ? "iPhone linked" : "No phone linked"}</h2>
      <p style={{ margin: 0, fontSize: 14 }}>
        This browser can't record activity. Your distance comes from the linked phone.
      </p>
      {linked && paired ? (
        <dl className="kv">
          <div>
            <dt>Device</dt>
            <dd>iPhone · iOS beta</dd>
          </div>
          <div>
            <dt>Signals</dt>
            <dd>Health · GPS · Motion</dd>
          </div>
          <div>
            <dt>Last proof</dt>
            <dd>{ago(live?.lastProofAt)}</dd>
          </div>
        </dl>
      ) : (
        <p className="notice" style={{ marginTop: 16 }}>
          {linked ? "Pair this browser to follow your progress live." : "Link the iPhone app to enter pools."}
        </p>
      )}
      <p style={{ marginTop: 18, marginBottom: 0 }}>
        <Link className="link" to="/app/link">
          {linked ? "Manage linked phone" : "Link a phone"}
        </Link>
      </p>
    </section>
  );
}

function LastResult({ entry }: { entry: Entry }) {
  const kept = entry.result === "kept";
  const bonus = entry.paid ? BigInt(entry.paid) - BigInt(entry.pool.stake) : BigInt(entry.pool.share);
  return (
    <section className="panel" style={{ marginBottom: 20, display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center" }}>
      <div>
        <div className="mono muted">{entry.pool.name} · settled</div>
        <div className="display" style={{ fontSize: 44 }}>
          {kept ? "Oath kept." : "Stake burned."}
        </div>
      </div>
      <div className="display signal" style={{ fontSize: 56 }}>
        {kept ? `+${xlm(bonus)}` : `−${xlm(entry.pool.stake)}`}
      </div>
      <div className="mono muted">
        {entry.pool.finished} finished · {entry.pool.committed - entry.pool.finished} burned
      </div>
    </section>
  );
}

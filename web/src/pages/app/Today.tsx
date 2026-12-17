import { Suspense, lazy } from "react";
import { Link } from "react-router";
import { SplitGrid } from "../../components/SplitGrid";
import { AssetIcon } from "../../components/AssetIcon";
import { Topo } from "../../components/Topo";
import { Track } from "../../components/Track";
import type { Entry, Live, Pool } from "../../lib/api";
import { ago, clock, goalBadge, km, money, moneyShort } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { useCountUp, useInView } from "../../lib/motion";
import { useWallet } from "../../lib/wallet";
import { AssetHead, PageHead, byAsset, dayLabel, openPools, progressOf, useAccount, useLive, usePools } from "./shared";
import { walkOf } from "./walks";

const WalkCard = lazy(() => import("./WalkCard"));

export function Today() {
  const now = useNow();
  const pools = usePools();
  const account = useAccount();
  const { demo } = useWallet();
  const entries = account.data?.entries ?? [];
  const live = useLive(entries);

  const active = entries.find((e) => e.pool.status === "open" || e.pool.status === "proving");
  const lastSettled = entries.find((e) => e.pool.status === "settled" && now - e.pool.settlesAt < 2 * 86_400);
  const linked = account.data?.linked ?? false;
  const synced = live.data?.device?.lastSeen;
  const kept = entries.filter((e) => e.result === "kept").length;
  const burned = entries.filter((e) => e.result === "burned").length;
  const upNext = openPools(pools.data ?? []).filter((p) => !entries.some((e) => e.poolId === p.id));
  // With nothing on the line, today's busiest pool takes the empty side of the page. Pots in
  // different assets don't compare, so the most people in decides.
  // The demo account's latest walk, drawn the way a running app shows it.
  const latestWalk = demo ? entries.find((e) => walkOf(e, now)) : undefined;
  const featured = upNext
    .filter((p) => p.status === "open")
    .reduce<Pool | undefined>((best, p) => (!best || p.committed > best.committed ? p : best), undefined);

  return (
    <>
      <PageHead
        title="Today"
        actions={
          <>
            <span className="chip mono">
              <span className="dot" />
              {demo ? (
                "Simulated phone"
              ) : linked ? (
                synced ? `iPhone · ${ago(synced)}` : "iPhone linked"
              ) : (
                <Link to="/app/link">Link iPhone</Link>
              )}
            </span>
            <Link className="btn" to="/app/pools">
              Commit to a pool
            </Link>
          </>
        }
      />

      {/* With nothing on the line, the latest result takes the big side and today's pools the other. */}
      <div className={active || lastSettled || featured ? "today-grid" : undefined}>
        {active ? (
          <OathCard entry={active} live={live.data} now={now} simulated={demo} />
        ) : lastSettled ? (
          <ResultSummary entry={lastSettled} />
        ) : (
          <NoOath />
        )}
        {(active || lastSettled || featured) && (
          <div className="today-side">
            {active ? (
              <>
                <PoolPulse entry={active} />
                {lastSettled && <ResultSummary entry={lastSettled} />}
              </>
            ) : featured ? (
              <FeaturedPool pool={featured} now={now} />
            ) : (
              <NoOath />
            )}
          </div>
        )}
      </div>

      {latestWalk && (
        <section style={{ marginTop: 28, maxWidth: 760 }} aria-label="Latest walk">
          <div className="activity-head">
            <h2 className="display">Latest walk</h2>
            <Link className="mono link" to="/app/history">
              All walks →
            </Link>
          </div>
          <Suspense fallback={<p className="mono muted">Loading map…</p>}>
            <WalkCard entry={latestWalk} now={now} />
          </Suspense>
        </section>
      )}

      {upNext.length > 0 && <UpNext pools={upNext} now={now} />}

      {kept + burned > 0 && (
        <p className="mono muted" style={{ marginTop: 20 }}>
          {kept} kept · {burned} burned
        </p>
      )}
    </>
  );
}

function OathCard({ entry, live, now, simulated }: { entry: Entry; live: Live | null; now: number; simulated: boolean }) {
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
        <span className="mono muted">{pool.name}</span>
        <span className="mono signal">
          <span className={progress && !done ? "dot live-blink" : "dot"} />{" "}
          {done ? "Kept" : simulated ? "Simulated steps" : progress ? "Live from iPhone" : "Waiting for iPhone"}
        </span>
      </div>
      <div className="body">
        <Track progress={ratio}>
          <div className="display" style={{ fontSize: 72 }}>
            {steps ? value.toLocaleString("en-US") : km(value)}
          </div>
          <div className="mono">
            {steps ? "steps" : "km"} of {steps ? pool.goal.toLocaleString("en-US") : km(pool.goal)}
          </div>
        </Track>
      </div>
      <div className="stats">
        <div>
          <div className="display">{clock(pool.closesAt - now)}</div>
          <div className="mono muted">{done ? "Left · stake coming back" : `Left · ${moneyShort(pool.stake)} ${pool.asset} at risk`}</div>
        </div>
        {!done && (
          <div>
            <div className="display">{steps ? toGo.toLocaleString("en-US") : `${km(toGo)} km`}</div>
            <div className="mono muted">To go</div>
          </div>
        )}
      </div>
    </section>
  );
}

function NoOath() {
  return (
    <section className="oath-card dark" style={{ position: "relative", overflow: "hidden" }}>
      <Topo seed={6} />
      <div style={{ position: "relative", padding: "24px 0" }}>
        <div className="mono muted">Today's oath</div>
        <h2 className="display" style={{ fontSize: 64, margin: "12px 0 20px" }}>
          Nothing on
          <br />
          the line.
        </h2>
        <Link className="btn light" to="/app/pools">
          See today's pools
        </Link>
      </div>
    </section>
  );
}

const SHOWN = 96;

/** The pool at a glance: one cell per entrant, filled once they finished, and what finishing pays now. */
function PoolPulse({ entry }: { entry: Entry }) {
  const { pool } = entry;
  const finishers = pool.finished + (entry.state === "committed" ? 1 : 0);
  const missed = BigInt(Math.max(pool.committed - finishers, 0));
  const lost = BigInt(pool.stake) * missed;
  const afterFee = lost - (lost * BigInt(pool.feeBps)) / 10_000n;
  const share = finishers > 0 ? afterFee / BigInt(finishers) : 0n;
  const shown = Math.min(pool.committed, SHOWN);
  const filled = Math.min(pool.finished, shown);

  return (
    <section className="pulse" aria-label="Pool progress">
      <div className="pulse-head">
        <div>
          <div className="display">
            {pool.finished}/{pool.committed}
          </div>
          <div className="mono muted">Finished</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="display signal">+{money(share)}</div>
          <div className="mono muted">{entry.state === "committed" ? "If you finish" : "Your share"}</div>
        </div>
      </div>
      <SplitGrid finished={filled} burned={shown - filled} columns={16} color="var(--ink)" burnColor="var(--ink)" />
      {pool.committed > SHOWN && <div className="mono muted">+{pool.committed - SHOWN} more</div>}
    </section>
  );
}

/** Settlement of the latest pool: "Oath kept." with the payout, or the burned stake. */
function ResultSummary({ entry }: { entry: Entry }) {
  const { pool } = entry;
  const kept = entry.result === "kept";
  const bonus = entry.paid ? BigInt(entry.paid) - BigInt(pool.stake) : BigInt(pool.share);
  const [ref, seen] = useInView<HTMLElement>(0.3);
  const amount = useCountUp(Number(kept ? bonus : BigInt(pool.stake)) / 1e7, seen, 1400, 2);

  return (
    <section className="result-card" ref={ref}>
      <div className="result-head dark">
        <Topo seed={3} />
        <div style={{ position: "relative" }}>
          <div className="mono">{pool.name} · settled</div>
          <div className="display" style={{ fontSize: 48, marginTop: 6 }}>
            {kept ? "Oath kept." : "Stake burned."}
          </div>
          <div className="display signal" style={{ fontSize: 76 }}>
            {kept ? "+" : "−"}
            {amount}
          </div>
          <div className="mono">
            {kept ? `${pool.asset} on top of your ${moneyShort(pool.stake)}` : `${pool.asset} split between the finishers`}
          </div>
        </div>
      </div>
      <div className="result-body">
        <div className="mono" style={{ display: "flex", gap: 14, fontSize: 11 }}>
          <span>■ {pool.finished} finished</span>
          <span>□ {pool.committed - pool.finished} burned</span>
        </div>
        {kept && (
          <dl className="kv">
            <div>
              <dt>Stake returned</dt>
              <dd>
                {money(pool.stake)} {pool.asset}
              </dd>
            </div>
            <div>
              <dt>Share of missed stakes</dt>
              <dd>
                +{money(bonus)} {pool.asset}
              </dd>
            </div>
            <div>
              <dt>
                <b>Paid to your wallet</b>
              </dt>
              <dd>
                <b>{entry.paid ? `${money(entry.paid)} ${pool.asset}` : "Paying…"}</b>
              </dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}

/** Today's busiest open pool, with what is riding on it and a way in. */
function FeaturedPool({ pool, now }: { pool: Pool; now: number }) {
  return (
    <Link className="featured dark" to={`/app/pools/${pool.id}`}>
      <div className="featured-body">
        <div className="mono signal">{pool.committed > 0 ? "Busiest pool today" : "Open now · be the first in"}</div>
        <div className="featured-title">
          <span className="display featured-badge">{goalBadge(pool.kind, pool.goal)}</span>
          <span className="display">{pool.name.replace(/^\d+K\s*/i, "")}</span>
        </div>
        <div className="featured-stats">
          <div>
            <div className="display">{pool.committed}</div>
            <div className="mono muted">In</div>
          </div>
          <div>
            <div className="display">{moneyShort(pool.pot)}</div>
            <div className="mono muted">{pool.asset} pot</div>
          </div>
          <div>
            <div className="display">{clock(pool.closesAt - now)}</div>
            <div className="mono muted">Left</div>
          </div>
        </div>
        <span className="btn light">
          Commit {moneyShort(pool.stake)} {pool.asset}
        </span>
      </div>
    </Link>
  );
}

/** Other open pools, one card each, in a group per asset. */
function UpNext({ pools, now }: { pools: Pool[]; now: number }) {
  return (
    <section style={{ marginTop: 28 }} aria-label="Up next">
      <div className="mono muted" style={{ marginBottom: 14 }}>
        Up next
      </div>
      {byAsset(pools).map(({ asset, pools: group }) => (
        <div key={asset} className="asset-group">
          <AssetHead asset={asset} pools={group} />
          <div className="up-next">
            {group.map((pool) => (
              <Link className="mini-pool" key={pool.id} to={`/app/pools/${pool.id}`}>
                <AssetIcon className="asset-icon" asset={pool.asset} size={30} />
                <span className="display goal">{goalBadge(pool.kind, pool.goal)}</span>
                <span className="display" style={{ fontSize: 18 }}>
                  {pool.name.replace(/^\d+K\s*/i, "")}
                </span>
                <span className="foot">
                  <span className="display stake">
                    {moneyShort(pool.stake)} <small>{pool.asset}</small>
                  </span>
                  <span className="mono muted">
                    {dayLabel(pool.closesAt, now) !== "Today" ? "Tmrw" : `${pool.committed} in`}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

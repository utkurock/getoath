import { Suspense, lazy } from "react";
import { Link, useParams } from "react-router";
import { AssetIcon } from "../../components/AssetIcon";
import { api } from "../../lib/api";
import { config } from "../../lib/config";
import { demoEntrants } from "../../lib/demo";
import { money, moneyShort, shortAddress } from "../../lib/format";
import { useNow, usePoll } from "../../lib/hooks";
import { useWallet } from "../../lib/wallet";
import { PageHead, useAccount } from "./shared";

const WalkCard = lazy(() => import("./WalkCard"));

/** One of the account's oaths: the walk, how the pool went, and everyone who was in it. */
export function OathDetail() {
  const id = Number(useParams().id);
  const now = useNow();
  const { address, demo } = useWallet();
  const account = useAccount();
  const entry = account.data?.entries.find((e) => e.poolId === id);
  const real = Boolean(entry && !entry.simulated);
  const listed = usePoll(real ? () => api.poolEntries(id).then((r) => r.entries) : null, 30_000, [id, real]);

  if (!account.data) return <p className="mono muted">Loading…</p>;
  if (!entry || !address) {
    return (
      <p className="notice">
        Not one of your oaths. <Link className="link" to="/app/history">Back to history</Link>
      </p>
    );
  }

  const { pool } = entry;
  const entrants = entry.simulated ? demoEntrants(entry, address) : (listed.data ?? []);
  const settled = pool.status === "settled";
  const missed = settled ? pool.committed - pool.finished : 0;
  const missedStakes = BigInt(pool.stake) * BigInt(missed);
  const fee = (missedStakes * BigInt(pool.feeBps)) / 10_000n;
  const date = new Date(pool.closesAt * 1000).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

  return (
    <div className="oath-detail">
      <Link className="mono link" to="/app/history">
        ← History
      </Link>
      <PageHead title={pool.name} />
      <p className="mono muted" style={{ margin: "-8px 0 20px" }}>
        {date}
        {entry.simulated && " · simulated"}
      </p>

      <div className="oath-detail-grid">
        {demo && (
          <Suspense fallback={<p className="mono muted">Loading map…</p>}>
            <WalkCard entry={entry} now={now} linked={false} />
          </Suspense>
        )}

        <section className="panel oath-summary" aria-label="How the pool went">
          <div className="asset-head">
            <AssetIcon asset={pool.asset} size={24} />
            <h2 className="display">
              {moneyShort(pool.stake)} {pool.asset} stake
            </h2>
          </div>
          <div className="oath-stats">
            <Stat label="In" value={String(pool.committed)} />
            <Stat label="Finished" value={String(pool.finished)} tone="gain" />
            <Stat label={settled ? "Burned" : "Not yet"} value={String(settled ? missed : pool.committed - pool.finished)} tone={settled && missed > 0 ? "loss" : undefined} />
          </div>
          <dl className="kv">
            <div>
              <dt>Pot</dt>
              <dd>
                {money(pool.pot)} {pool.asset}
              </dd>
            </div>
            <div>
              <dt>Missed stakes</dt>
              <dd>
                {money(missedStakes)} {pool.asset}
              </dd>
            </div>
            <div>
              <dt>Protocol fee ({pool.feeBps / 100}%)</dt>
              <dd>
                {money(fee)} {pool.asset}
              </dd>
            </div>
            <div>
              <dt>Each finisher's share</dt>
              <dd className="gain">
                +{money(pool.share)} {pool.asset}
              </dd>
            </div>
            <div>
              <dt>
                <b>You</b>
              </dt>
              <dd>
                <b className={entry.result === "kept" ? "gain" : entry.result === "burned" ? "loss" : undefined}>
                  {entry.paid
                    ? `Paid ${money(entry.paid)} ${pool.asset}`
                    : entry.result === "burned"
                      ? `Burned ${moneyShort(pool.stake)} ${pool.asset}`
                      : entry.result === "kept"
                        ? "Finished · paying soon"
                        : "In · day still running"}
                </b>
              </dd>
            </div>
          </dl>
          {!entry.simulated && (
            <Link className="mono link" to={`/app/pools/${pool.id}`}>
              Pool page →
            </Link>
          )}
        </section>
      </div>

      <section className="table-panel" style={{ marginTop: 24 }}>
        <header>
          <h2 className="display">Who was in</h2>
          <span className="mono muted">
            {entrants.length} in · {entrants.filter((e) => e.result === "kept").length} kept ·{" "}
            {entrants.filter((e) => e.result === "burned").length} burned
            {entry.simulated && " · simulated accounts"}
          </span>
        </header>
        <div className="table-scroll">
          <table className="pools">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Account</th>
                <th className="hide-sm">Joined (UTC)</th>
                <th className="num">Result</th>
                <th className="num">Paid</th>
              </tr>
            </thead>
            <tbody>
              {real && !listed.data && (
                <tr>
                  <td colSpan={5} className="muted">
                    {listed.error ? "Could not load who was in. Retrying…" : "Loading…"}
                  </td>
                </tr>
              )}
              {entrants.map((e, i) => {
                const you = e.address === address;
                return (
                  <tr key={e.address} className={you ? "you" : undefined}>
                    <td className="num mono muted">{i + 1}</td>
                    <td className="mono">
                      {entry.simulated && !you ? (
                        shortAddress(e.address)
                      ) : (
                        <a className="link" href={`${config.explorer}/account/${e.address}`} target="_blank" rel="noreferrer">
                          {shortAddress(e.address)}
                        </a>
                      )}
                      {you && <span className="tag" style={{ marginLeft: 10 }}>You</span>}
                    </td>
                    <td className="hide-sm mono muted">
                      {e.committedAt
                        ? new Date(e.committedAt * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })
                        : "—"}
                    </td>
                    <td className="num">
                      {e.result === "kept" ? (
                        <span className="gain mono">Kept</span>
                      ) : e.result === "burned" ? (
                        <span className="loss mono">Burned</span>
                      ) : (
                        <span className="mono muted">In</span>
                      )}
                    </td>
                    <td className={e.paid ? "num gain" : "num"}>
                      {e.paid ? (
                        <>
                          {money(e.paid)}
                          <span className="hide-sm"> {pool.asset}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "gain" | "loss" }) {
  return (
    <div>
      <div className={tone ? `display ${tone}` : "display"}>{value}</div>
      <div className="mono muted">{label}</div>
    </div>
  );
}

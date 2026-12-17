import { Suspense, lazy } from "react";
import { Link } from "react-router";
import type { Entry } from "../../lib/api";
import { config } from "../../lib/config";
import { money, moneyShort } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { useWallet } from "../../lib/wallet";
import { PageHead, useAccount, usePools } from "./shared";
import { walkOf } from "./walks";

const WalkCard = lazy(() => import("./WalkCard"));

export function History() {
  const now = useNow();
  const account = useAccount();
  const { demo } = useWallet();
  // One pool contract per asset.
  const contracts = new Map((usePools().data ?? []).map((p) => [p.asset, p.contractId]));
  const entries = account.data?.entries ?? [];
  const kept = entries.filter((e) => e.result === "kept").length;
  const burned = entries.filter((e) => e.result === "burned").length;

  return (
    <>
      <PageHead title="History" />
      <p className="mono muted" style={{ margin: "0 0 16px" }}>
        {kept} kept · {burned} burned
      </p>

      {demo && entries.some((e) => walkOf(e, now)) && (
        <section aria-label="Walks" style={{ marginBottom: 32 }}>
          <div className="activity-head">
            <h2 className="display">Walks</h2>
            <span className="mono muted">Simulated routes · last 20</span>
          </div>
          <Suspense fallback={<p className="mono muted">Loading maps…</p>}>
            <div className="walk-feed">
              {entries
                .filter((e) => walkOf(e, now))
                .slice(0, 20)
                .map((e) => (
                  <WalkCard key={e.poolId} entry={e} now={now} />
                ))}
            </div>
          </Suspense>
        </section>
      )}

      <section className="table-panel">
        <header>
          <h2 className="display">Oaths</h2>
          <span className="mono muted">Last 60</span>
        </header>
        <div className="table-scroll">
          <table className="pools">
            <thead>
              <tr>
                <th>Pool</th>
                <th>Date</th>
                <th className="num hide-sm">Stake</th>
                <th className="num hide-sm">Finished</th>
                <th className="num">Result</th>
                <th className="num">Paid</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">
                    No oaths yet. <Link className="link" to="/app/pools">Make your first one</Link>.
                  </td>
                </tr>
              )}
              {entries.map((e) => (
                <tr key={e.poolId}>
                  <td className="name">
                    <Link to={`/app/history/${e.poolId}`} style={{ textDecoration: "none" }}>
                      {e.pool.name}
                    </Link>
                  </td>
                  <td>
                    {new Date(e.pool.closesAt * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}
                    <span className="hide-sm">, {new Date(e.pool.closesAt * 1000).getUTCFullYear()}</span>
                    {e.simulated && <span className="mono muted"> · sim</span>}
                  </td>
                  <td className="num hide-sm">
                    {moneyShort(e.pool.stake)} {e.pool.asset}
                  </td>
                  <td className="num hide-sm">
                    {e.pool.finished} / {e.pool.committed}
                  </td>
                  <td className="num">
                    {e.result === "kept" ? (
                      <span className="tag">Kept</span>
                    ) : e.result === "burned" ? (
                      <span className="signal mono">Burned</span>
                    ) : (
                      <span className="mono muted">{e.state === "finished" ? "Settling" : "Pending"}</span>
                    )}
                  </td>
                  <td className="num">
                    {e.paid ? (
                      <>
                        {money(e.paid)}
                        <span className="hide-sm"> {e.pool.asset}</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="mono muted" style={{ marginTop: 16, display: "flex", gap: 16 }}>
        {[...contracts].map(([asset, id]) => (
          <a key={asset} className="link" href={`${config.explorer}/contract/${id}`} target="_blank" rel="noreferrer">
            {asset} contract
          </a>
        ))}
      </p>
    </>
  );
}

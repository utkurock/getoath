import { Link } from "react-router";
import type { Entry } from "../../lib/api";
import { config } from "../../lib/config";
import { xlm, xlmShort } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { PageHead, useAccount } from "./shared";

export function History() {
  const now = useNow();
  const account = useAccount();
  const entries = account.data?.entries ?? [];
  const kept = entries.filter((e) => e.result === "kept").length;
  const burned = entries.filter((e) => e.result === "burned").length;

  return (
    <>
      <PageHead title="History" />
      <p className="mono muted" style={{ margin: "0 0 16px" }}>
        {kept} kept · {burned} burned
      </p>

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
                    <Link to={`/app/pools/${e.poolId}`} style={{ textDecoration: "none" }}>
                      {e.pool.name}
                    </Link>
                  </td>
                  <td>{new Date(e.pool.closesAt * 1000).toLocaleDateString("en-US", { timeZone: "UTC" })}</td>
                  <td className="num hide-sm">{xlmShort(e.pool.stake)} XLM</td>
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
                  <td className="num">{e.paid ? `${xlm(e.paid)} XLM` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="mono muted" style={{ marginTop: 16 }}>
        
        <a className="link" href={`${config.explorer}/contract/${config.contractId}`} target="_blank" rel="noreferrer">
          Contract
        </a>
      </p>
    </>
  );
}

import { Link } from "react-router";
import type { Entry } from "../../lib/api";
import { config } from "../../lib/config";
import { xlm, xlmShort } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { PageHead, useAccount } from "./shared";

const DAYS = ["S", "M", "T", "W", "T", "F", "S"];

function Week({ entries, now }: { entries: Entry[]; now: number }) {
  const today = now - (now % 86_400);
  const days = Array.from({ length: 7 }, (_, i) => today - (6 - i) * 86_400);
  return (
    <div className="week" aria-label="Last seven days">
      {days.map((day) => {
        const mine = entries.filter((e) => e.pool.closesAt >= day && e.pool.closesAt < day + 86_400);
        const status = mine.some((e) => e.result === "burned")
          ? "burned"
          : mine.some((e) => e.result === "pending")
            ? "pending"
            : mine.length
              ? "kept"
              : "";
        return (
          <div key={day}>
            <div className={`cell ${status}`} title={status || "no pool"} />
            <div className="mono" style={{ marginTop: 6 }}>
              {DAYS[new Date(day * 1000).getUTCDay()]}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function History() {
  const now = useNow();
  const account = useAccount();
  const entries = account.data?.entries ?? [];
  const kept = entries.filter((e) => e.result === "kept").length;
  const burned = entries.filter((e) => e.result === "burned").length;

  return (
    <>
      <PageHead title="History" />
      <section className="panel" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
          <span className="mono">This week</span>
          <span className="mono">
            {kept} kept · {burned} burned
          </span>
        </div>
        <Week entries={entries} now={now} />
      </section>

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
                <th className="num">Stake</th>
                <th className="num">Finished</th>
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
                  <td className="num">{xlmShort(e.pool.stake)} XLM</td>
                  <td className="num">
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
        Every payout is on-chain.{" "}
        <a className="link" href={`${config.explorer}/contract/${config.contractId}`} target="_blank" rel="noreferrer">
          View the pool contract
        </a>
      </p>
    </>
  );
}

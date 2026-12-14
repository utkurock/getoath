import { useState } from "react";
import { Link, useParams } from "react-router";
import { Topo } from "../../components/Topo";
import { api } from "../../lib/api";
import { config } from "../../lib/config";
import { KIND_LABEL, clock, goalBadge, goalText, xlm, xlmShort } from "../../lib/format";
import { useNow, usePoll } from "../../lib/hooks";
import { commitToPool } from "../../lib/stellar";
import { useWallet } from "../../lib/wallet";
import { useAccount } from "./shared";

export function PoolDetail() {
  const id = Number(useParams().id);
  const now = useNow();
  const { address, balance, refreshBalance } = useWallet();
  const pool = usePoll(() => api.pool(id), 15_000, [id]);
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const p = pool.data;
  if (pool.error && !p) return <p className="notice error">This pool does not exist.</p>;
  if (!p) return <p className="mono muted">Loading pool…</p>;

  const entry = account.data?.entries.find((e) => e.poolId === p.id);
  const linked = account.data?.linked ?? false;
  const enough = balance !== null && BigInt(balance) >= BigInt(p.stake) + 10_000_000n;
  const open = p.status === "open";

  async function onCommit() {
    if (!address || !p) return;
    setBusy(true);
    setError(null);
    try {
      setTxHash(await commitToPool(address, p.id));
      await Promise.all([refreshBalance(), pool.reload(), account.reload()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The transaction failed.");
    } finally {
      setBusy(false);
    }
  }

  let action;
  if (entry || txHash) {
    action = (
      <p className="notice">
        You're in. Move before 23:59 UTC; the iPhone app submits the proof.
        {txHash && (
          <>
            {" "}
            <a className="link" href={`${config.explorer}/tx/${txHash}`} target="_blank" rel="noreferrer">
              View transaction
            </a>
          </>
        )}
      </p>
    );
  } else if (!open) {
    action = <p className="notice">This pool is {p.status === "upcoming" ? "not open yet" : "closed for commits"}.</p>;
  } else if (!address) {
    action = (
      <Link className="btn block" to="/app">
        Connect wallet to commit
      </Link>
    );
  } else if (!linked) {
    action = (
      <Link className="btn block" to="/app/link">
        Link your phone to commit
      </Link>
    );
  } else {
    action = (
      <>
        <button className="btn block" onClick={onCommit} disabled={busy || !enough}>
          {busy ? "Confirm in Freighter…" : `Commit ${xlmShort(p.stake)} XLM`}
        </button>
        {!enough && (
          <p className="notice">
            Not enough XLM for this stake and fees.{" "}
            <Link className="link" to="/app/wallet">
              Fund your wallet
            </Link>
          </p>
        )}
      </>
    );
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <section className="commit-hero dark">
        <Topo seed={2} />
        <div className="mono" style={{ position: "relative", display: "flex", justifyContent: "space-between" }}>
          <Link to="/app/pools" style={{ textDecoration: "none" }} aria-label="Back to pools">
            ←
          </Link>
          <span>
            Pool · {KIND_LABEL[p.kind]} · closes 23:59 UTC · {open ? `${clock(p.closesAt - now)} left` : p.status}
          </span>
        </div>
        <h1 className="display">
          {goalBadge(p.kind, p.goal)} {p.name.replace(/^\d+K\s*/i, "")}
        </h1>
        <div className="mono" style={{ position: "relative" }}>
          {p.committed} in · pot {xlmShort(p.pot)} XLM
        </div>
      </section>

      <section style={{ padding: "8px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end" }}>
          <div>
            <div className="mono">Your stake</div>
            <div className="display" style={{ fontSize: 64 }}>
              {xlmShort(p.stake)} XLM
            </div>
          </div>
          <div className="mono" style={{ textAlign: "right" }}>
            Balance
            <br />
            <b>{balance === null ? "—" : `${xlm(balance)} XLM`}</b>
          </div>
        </div>

        <div className="outcomes">
          <div className="dark">
            <div className="mono">
              {KIND_LABEL[p.kind]} {goalText(p.kind, p.goal)}
            </div>
            <h3 className="display">
              Stake
              <br />
              back
            </h3>
            <p style={{ margin: 0 }}>Plus a share of missed stakes.</p>
          </div>
          <div className="hatched">
            <div className="mono">Miss 23:59 UTC</div>
            <h3 className="display">
              Stake
              <br />
              burns
            </h3>
            <p style={{ margin: 0 }}>Your {xlmShort(p.stake)} XLM is split between everyone who finished.</p>
          </div>
        </div>

        <p className="mono muted">Verified by your iPhone · Protocol fee {p.feeBps / 100}% of missed stakes</p>
        {action}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <p style={{ textAlign: "center", fontSize: 14 }}>Locked until settlement. No way out once you commit.</p>
      </section>
    </div>
  );
}

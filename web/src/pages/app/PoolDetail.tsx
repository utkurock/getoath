import { useState } from "react";
import { Link, useParams } from "react-router";
import { Topo } from "../../components/Topo";
import { api, demoJoinError } from "../../lib/api";
import { config } from "../../lib/config";
import { clock, goalBadge, goalText, money, moneyShort } from "../../lib/format";
import { useNow, usePoll } from "../../lib/hooks";
import { commitToPool } from "../../lib/stellar";
import { useWallet } from "../../lib/wallet";
import { useAccount } from "./shared";

export function PoolDetail() {
  const id = Number(useParams().id);
  const now = useNow();
  const { address, balances, refreshBalance, demo } = useWallet();
  const pool = usePoll(() => api.pool(id), 15_000, [id]);
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const p = pool.data;
  if (pool.error && !p) return <p className="notice error">Pool not found.</p>;
  if (!p) return <p className="mono muted">Loading pool…</p>;

  const entry = account.data?.entries.find((e) => e.poolId === p.id);
  // One pool a day, across XLM and USDC: the contract enforces it within each asset.
  const day = (t: number) => Math.floor(t / 86_400);
  const other = account.data?.entries.find((e) => e.poolId !== p.id && day(e.pool.closesAt) === day(p.closesAt));
  const linked = account.data?.linked ?? false;
  // Every commit also pays a network fee in XLM: keep one XLM back for it.
  const balance = balances === null ? null : p.asset === "XLM" ? balances.XLM : balances.USDC;
  const reserve = p.asset === "XLM" ? 10_000_000n : 0n;
  const trusted = balance !== null;
  const enough = trusted && BigInt(balance) >= BigInt(p.stake) + reserve && BigInt(balances!.XLM) >= 10_000_000n;
  const open = p.status === "open";

  async function onCommit() {
    if (!address || !p) return;
    setBusy(true);
    setError(null);
    try {
      // The demo account's key stays on the server, which signs its commit.
      setTxHash(demo ? (await api.demoJoin(p.id)).hash : await commitToPool(address, p));
      await Promise.all([refreshBalance(), pool.reload(), account.reload()]);
    } catch (err) {
      setError(demo ? demoJoinError(err) : err instanceof Error ? err.message : "The transaction failed.");
    } finally {
      setBusy(false);
    }
  }

  let action;
  if (entry || txHash) {
    action = (
      <>
        <div className="btn block signal in-pool" role="status">
          You're in
        </div>
        {txHash && (
          <p className="mono" style={{ textAlign: "center", margin: "12px 0 0", fontSize: 11 }}>
            <a className="link" href={`${config.explorer}/tx/${txHash}`} target="_blank" rel="noreferrer">
              View transaction
            </a>
          </p>
        )}
      </>
    );
  } else if (!open) {
    action = <p className="notice">{p.status === "upcoming" ? "Not open yet." : "Closed."}</p>;
  } else if (other) {
    action = (
      <p className="notice">
        You're already in{" "}
        <Link className="link" to={`/app/pools/${other.poolId}`}>
          {other.pool.name} · {other.pool.asset}
        </Link>{" "}
        that day. One pool a day.
      </p>
    );
  } else if (demo && p.asset !== "XLM") {
    action = <p className="notice">The demo account plays the XLM pools. Connect your own wallet for USDC.</p>;
  } else if (demo) {
    action = (
      <>
        <button className="btn block" onClick={onCommit} disabled={busy}>
          {busy ? "Committing…" : `Commit ${moneyShort(p.stake)} ${p.asset}`}
        </button>
        <p className="mono muted" style={{ textAlign: "center", fontSize: 10, margin: "10px 0 0" }}>
          Signed for the demo account · its simulated phone finishes an hour later
        </p>
      </>
    );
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
          {busy ? "Confirm in your wallet…" : `Commit ${moneyShort(p.stake)} ${p.asset}`}
        </button>
        {!enough && (
          <p className="notice">
            {trusted || balances === null ? `Not enough ${p.asset}.` : "Add USDC to your wallet first."}{" "}
            <Link className="link" to="/app/wallet">
              {trusted || balances === null ? "Fund" : "Add USDC"}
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
        <div className="mono" style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
          <Link className="chip on-dark" to="/app/pools" aria-label="Back to pools">
            <svg viewBox="0 0 12 20" width="9" height="15" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 2 2 10l8 8" />
            </svg>
          </Link>
          <span>
            {open ? `Closes 23:59 UTC · ${clock(p.closesAt - now)} left` : p.status}
          </span>
        </div>
        <h1 className="display">
          {goalBadge(p.kind, p.goal)} {p.name.replace(/^\d+K\s*/i, "")}
        </h1>
        <div className="mono" style={{ position: "relative" }}>
          {p.committed} in · pot {moneyShort(p.pot)} {p.asset}
        </div>
      </section>

      <section style={{ padding: "8px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end" }}>
          <div>
            <div className="mono">Your stake</div>
            <div className="display" style={{ fontSize: 64 }}>
              {moneyShort(p.stake)} {p.asset}
            </div>
          </div>
          <div className="mono" style={{ textAlign: "right" }}>
            Balance
            <br />
            <b>{balance === null ? "—" : `${money(balance)} ${p.asset}`}</b>
          </div>
        </div>

        <div className="outcomes">
          <div className="dark">
            <div className="mono">{goalText(p.kind, p.goal)}</div>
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
            <p style={{ margin: 0 }}>Split between everyone who finished.</p>
          </div>
        </div>

        <p className="mono muted">
          Verified by {demo ? "a simulated iPhone" : "your iPhone"} · fee {p.feeBps / 100}%
        </p>
        <div className="commit-bar">
          {action}
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <p className="mono muted" style={{ textAlign: "center", fontSize: 10, margin: "12px 0 0" }}>
            Locked until settlement · no way out
          </p>
        </div>
      </section>
    </div>
  );
}

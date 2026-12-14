import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Logo } from "../../components/Logo";
import { Topo } from "../../components/Topo";
import { xlm, shortAddress } from "../../lib/format";
import { useWallet } from "../../lib/wallet";
import "./app.css";

const NAV = [
  ["/app", "Today"],
  ["/app/pools", "Pools"],
  ["/app/history", "History"],
  ["/app/wallet", "Wallet"],
  ["/app/link", "Linked phone"],
] as const;

export function AppLayout() {
  const { address, balance } = useWallet();
  const { pathname } = useLocation();
  const browsing = pathname.startsWith("/app/pools");

  if (!address && !browsing) return <Connect />;

  return (
    <div className="app">
      <aside className="side dark">
        <div className="logo">
          <Logo to="/app" />
        </div>
        <nav aria-label="Web app">
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/app"}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="account">
          {address ? (
            <>
              <div className="mono muted">{shortAddress(address)}</div>
              <div className="display" style={{ fontSize: 30 }}>
                {balance === null ? "—" : `${xlm(balance)} XLM`}
              </div>
            </>
          ) : (
            <Link className="btn light small" to="/app">
              Connect wallet
            </Link>
          )}
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

function Connect() {
  const { connect } = useWallet();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onConnect() {
    setBusy(true);
    setError(null);
    try {
      await connect();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="split-screen" style={{ background: "var(--white)" }}>
      <section className="left dark">
        <Topo />
        <div style={{ position: "relative" }}>
          <Logo />
        </div>
        <div style={{ position: "relative", marginTop: "auto", marginBottom: "auto" }}>
          <div className="mono signal">Step 01 / 03 · Connect your wallet</div>
          <h1 className="display">
            No wallet.
            <br />
            No oath.
          </h1>
          <p style={{ maxWidth: 380 }}>
            Stakes lock in the pool contract and payouts land in your wallet. Use the same account as the iPhone app.
          </p>
        </div>
      </section>
      <section className="right">
        <ol className="steps-list">
          <li>
            <span className="mono">01</span>
            <span>
              Install <a href="https://www.freighter.app" target="_blank" rel="noreferrer">Freighter</a> and switch it to
              Testnet.
            </span>
          </li>
          <li>
            <span className="mono">02</span>
            <span>Import the account your iPhone app uses, or fund a new one from the Wallet page.</span>
          </li>
          <li>
            <span className="mono">03</span>
            <span>Connect, then link your phone to unlock every pool.</span>
          </li>
        </ol>
        <button className="btn block" onClick={onConnect} disabled={busy}>
          {busy ? "Connecting…" : "Connect Stellar wallet"}
        </button>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <p style={{ textAlign: "center" }}>
          <Link className="link" to="/app/pools">
            Browse pools first
          </Link>
        </p>
      </section>
    </div>
  );
}

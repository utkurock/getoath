import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Logo } from "../../components/Logo";
import { Topo } from "../../components/Topo";
import { money, shortAddress } from "../../lib/format";
import { useWallet } from "../../lib/wallet";
import { ConnectSteps } from "./ConnectSteps";
import { WalletPicker } from "./WalletPicker";
import "./app.css";

// Three places; history and the phone link live inside Wallet and Today.
const NAV = [
  ["/app", "Today"],
  ["/app/pools", "Pools"],
  ["/app/wallet", "Wallet"],
] as const;

export function AppLayout() {
  const { address, balances, demo, disconnect } = useWallet();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Pools and the faucet are open without a wallet.
  const browsing = pathname.startsWith("/app/pools") || pathname === "/app/faucet";

  if (!address && !browsing) return <Connect />;

  return (
    <div className="app">
      <aside className="side dark">
        <div className="logo">
          {/* One click goes to Today; a second, quick one leaves the app for the landing page. */}
          <Logo to="/app" onDoubleClick={() => navigate("/")} />
        </div>
        <nav aria-label="Web app">
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/app"}>
              {label}
            </NavLink>
          ))}
        </nav>
        <NavLink className="side-faucet mono" to="/app/faucet">
          <svg width="12" height="15" viewBox="0 0 12 15" aria-hidden>
            <path d="M6 0C6 0 0 6.6 0 9.6A6 6 0 0 0 12 9.6C12 6.6 6 0 6 0Z" fill="currentColor" />
          </svg>
          <span>Faucet</span>
        </NavLink>
        <div className="account">
          {address ? (
            <>
              {demo && <div className="mono signal">Demo account</div>}
              <div className="mono muted">{shortAddress(address)}</div>
              <div className="display" style={{ fontSize: 30 }}>
                {balances === null ? "—" : `${money(balances.XLM)} XLM`}
              </div>
              {balances?.USDC != null && <div className="mono muted">{money(balances.USDC)} USDC</div>}
            </>
          ) : (
            <Link className="btn light small" to="/app">
              Connect wallet
            </Link>
          )}
        </div>
      </aside>
      <main className="main page-in" key={pathname}>
        {demo && (
          <p className="notice demo-banner">
            <span>
              <b>Demo account.</b> One of 80 testnet wallets that keep the pools busy. From 17 December its pools, stakes
              and payouts are real testnet transactions. The two weeks before, and every walk and step count, are
              simulated, and its balance includes them.
            </span>
            <button className="link" onClick={() => (disconnect(), navigate("/app"))}>
              Exit demo
            </button>
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}

function Connect() {
  const { connect, enterDemo } = useWallet();
  const [picking, setPicking] = useState(false);
  const [demoError, setDemoError] = useState(false);

  return (
    <div className="connect page-in">
      <section className="connect-left dark">
        <Topo />
        <div style={{ position: "relative" }}>
          <Logo />
        </div>
        <div className="connect-copy">
          <div className="mono signal">Web app · Stellar testnet</div>
          <h1 className="display">
            No wallet.
            <br />
            <span className="signal">No oath.</span>
          </h1>
          <p>Connect the Stellar account your iPhone uses, then follow pools, commit and watch today from the big screen.</p>
        </div>
      </section>

      <section className="connect-right">
        <div className="connect-panel">
          <ConnectSteps />
          <button className="btn block" onClick={() => setPicking(true)}>
            Connect Stellar wallet
          </button>
          <button className="btn block ghost" onClick={() => enterDemo().catch(() => setDemoError(true))}>
            Try the demo account
          </button>
          {demoError && <p className="notice error">The demo account is not available right now.</p>}
          <p style={{ textAlign: "center", margin: 0 }}>
            <Link className="link" to="/app/pools">
              Browse pools first
            </Link>
            {" · "}
            <Link className="link" to="/app/faucet">
              Testnet faucet
            </Link>
          </p>
        </div>
      </section>
      {picking && <WalletPicker onPick={connect} onClose={() => setPicking(false)} />}
    </div>
  );
}


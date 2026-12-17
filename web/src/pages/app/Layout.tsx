import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Logo } from "../../components/Logo";
import { Topo } from "../../components/Topo";
import { money, shortAddress } from "../../lib/format";
import { useWallet } from "../../lib/wallet";
import { ConnectSteps } from "./ConnectSteps";
import { WalletPicker } from "./WalletPicker";
import "./app.css";

// Four places; history and the phone link live inside Wallet and Today. Demo is a sample account.
const NAV = [
  ["/app", "Today"],
  ["/app/pools", "Pools"],
  ["/app/wallet", "Wallet"],
  ["/app/demo", "Demo"],
] as const;

export function AppLayout() {
  const { address, balances } = useWallet();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Pools and the sample account need no wallet.
  const browsing = pathname.startsWith("/app/pools") || pathname.startsWith("/app/demo");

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
        <div className="account">
          {address ? (
            <>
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
        <Outlet />
      </main>
    </div>
  );
}

function Connect() {
  const { connect } = useWallet();
  const [picking, setPicking] = useState(false);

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
          <p style={{ textAlign: "center", margin: 0 }}>
            <Link className="link" to="/app/pools">
              Browse pools first
            </Link>
            {" · "}
            <Link className="link" to="/app/demo">
              See a sample account
            </Link>
          </p>
        </div>
      </section>
      {picking && <WalletPicker onPick={connect} onClose={() => setPicking(false)} />}
    </div>
  );
}


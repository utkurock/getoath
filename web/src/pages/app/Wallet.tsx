import { useState } from "react";
import { useNavigate } from "react-router";
import { config } from "../../lib/config";
import { xlm } from "../../lib/format";
import { fundWithFriendbot } from "../../lib/stellar";
import { useWallet } from "../../lib/wallet";
import { PageHead } from "./shared";

export function Wallet() {
  const { address, balance, refreshBalance, disconnect } = useWallet();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!address) return null;

  async function fund() {
    setBusy(true);
    setMessage(null);
    try {
      await fundWithFriendbot(address!);
      await refreshBalance();
      setMessage("Funded with testnet XLM.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Funding failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHead title="Wallet" />
      <div style={{ display: "grid", gap: 16, maxWidth: 720 }}>
        <section className="panel">
          <div className="mono muted">Balance · testnet</div>
          <div className="display" style={{ fontSize: 72 }}>
            {balance === null ? "Not funded" : `${xlm(balance)} XLM`}
          </div>
          <dl className="kv">
            <div>
              <dt>Address</dt>
              <dd style={{ wordBreak: "break-all" }}>{address}</dd>
            </div>
            <div>
              <dt>Network</dt>
              <dd>Stellar testnet</dd>
            </div>
          </dl>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 18 }}>
            <button className="btn" onClick={fund} disabled={busy}>
              {busy ? "Funding…" : "Get testnet XLM"}
            </button>
            <button className="btn ghost" onClick={() => navigator.clipboard.writeText(address)}>
              Copy address
            </button>
            <a className="btn light" style={{ border: "2px solid var(--ink)" }} href={`${config.explorer}/account/${address}`} target="_blank" rel="noreferrer">
              Explorer
            </a>
          </div>
          {message && <p className="notice">{message}</p>}
        </section>
        <section className="panel">
          <div className="mono muted">One account, two screens</div>
          <p>
            The iPhone app and this browser must use the same Stellar account. Import the app's secret key into
            Freighter, or import Freighter's key into the app (Wallet → Import key).
          </p>
          <button
            className="link"
            onClick={() => {
              disconnect();
              navigate("/app");
            }}
          >
            Disconnect this browser
          </button>
        </section>
      </div>
    </>
  );
}

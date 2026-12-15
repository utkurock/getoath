import { useState } from "react";
import { useNavigate } from "react-router";
import { config } from "../../lib/config";
import { xlm } from "../../lib/format";
import { fundWithFriendbot } from "../../lib/stellar";
import { ThemeSwitch } from "../../lib/theme";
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
        <section className="panel" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div className="mono muted">Appearance</div>
          <ThemeSwitch />
        </section>
        <button
          className="link muted"
          style={{ justifySelf: "start", fontSize: 14 }}
          onClick={() => {
            disconnect();
            navigate("/app");
          }}
        >
          Disconnect
        </button>
      </div>
    </>
  );
}

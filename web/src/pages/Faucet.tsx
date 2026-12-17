import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { AssetIcon } from "../components/AssetIcon";
import { SiteFooter, SiteNav } from "../components/Site";
import { type Asset, api, faucetError } from "../lib/api";
import { config } from "../lib/config";
import "./legal.css";
import "./faucet.css";

const GIFTS: { asset: Asset; amount: string; note: string }[] = [
  { asset: "XLM", amount: "100 XLM", note: "A new account gets 10,000 XLM from friendbot instead." },
  { asset: "USDC", amount: "10 USDC", note: "Bought on the testnet DEX. The account needs a USDC trustline." },
];

/** Testnet XLM and USDC for any Stellar account, once a day each, inside the site's menu and footer. */
export function Faucet() {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState<Asset | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string; hash?: string | null } | null>(null);

  async function drip(asset: Asset, e?: FormEvent) {
    e?.preventDefault();
    setBusy(asset);
    setResult(null);
    try {
      const gift = await api.faucet(address.trim(), asset);
      setResult({ ok: true, text: `${Number(gift.amount).toLocaleString("en-US")} ${gift.asset} sent.`, hash: gift.hash });
    } catch (err) {
      setResult({ ok: false, text: faucetError(err, asset) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="legal page-in">
      <header className="legal-hero dark">
        <SiteNav />
        <div className="wrap legal-title">
          <div className="mono signal">Stellar testnet</div>
          <h1 className="display">
            Testnet <span className="signal">faucet</span>
          </h1>
          <p>XLM and USDC to try OATH with. Test money only: it has no value and stays on testnet.</p>
        </div>
      </header>

      <main className="wrap faucet-body">
        <form className="faucet-form" onSubmit={(e) => drip("XLM", e)}>
          <label className="mono muted" htmlFor="faucet-address">
            Stellar account
          </label>
          <input
            id="faucet-address"
            className="faucet-input mono"
            placeholder="G…"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <div className="faucet-gifts">
            {GIFTS.map((g) => (
              <div key={g.asset} className="faucet-gift">
                <div className="asset-head">
                  <AssetIcon asset={g.asset} size={28} />
                  <span className="display">{g.amount}</span>
                </div>
                <p className="muted">{g.note}</p>
                <button
                  type={g.asset === "XLM" ? "submit" : "button"}
                  className="btn block"
                  disabled={!address.trim() || busy !== null}
                  onClick={g.asset === "USDC" ? () => void drip("USDC") : undefined}
                >
                  {busy === g.asset ? "Sending…" : `Get ${g.amount}`}
                </button>
              </div>
            ))}
          </div>
          {result && (
            <p className={result.ok ? "notice" : "notice error"} role="status">
              {result.text}{" "}
              {result.hash && (
                <a className="link" href={`${config.explorer}/tx/${result.hash}`} target="_blank" rel="noreferrer">
                  View transaction
                </a>
              )}
            </p>
          )}
        </form>

        <ul className="faucet-notes muted">
          <li>Once a day for each account and asset.</li>
          <li>
            To hold USDC, add it in the <Link className="link" to="/app/wallet">web app's wallet</Link> or the iPhone app first.
          </li>
          <li>
            More USDC: <a className="link" href={config.usdc.faucet} target="_blank" rel="noreferrer">Circle's testnet faucet</a>.
          </li>
        </ul>
      </main>

      <footer className="legal-footer dark">
        <div className="wrap">
          <SiteFooter />
        </div>
      </footer>
    </div>
  );
}

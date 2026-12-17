import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Topo } from "../../components/Topo";
import { type Asset, api, faucetError } from "../../lib/api";
import { config } from "../../lib/config";
import { money } from "../../lib/format";
import { usePoll } from "../../lib/hooks";
import { addUsdc, transfers } from "../../lib/stellar";
import { ThemeSwitch } from "../../lib/theme";
import { useWallet } from "../../lib/wallet";
import { ActivityList, activityOf } from "./activity";
import { PageHead, useAccount } from "./shared";

const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);

export function Wallet() {
  const { address, balances, refreshBalance, disconnect, demo } = useWallet();
  const navigate = useNavigate();
  const account = useAccount();
  const moves = usePoll(address ? () => transfers(address) : null, 30_000, [address]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!address) return null;

  const entries = account.data?.entries ?? [];
  const linked = account.data?.linked ?? false;
  // Totals per asset: XLM always, USDC once there is a USDC oath.
  const totals = (["XLM", "USDC"] as const)
    .filter((asset) => asset === "XLM" || entries.some((e) => e.pool.asset === asset))
    .map((asset) => {
      const mine = entries.filter((e) => e.pool.asset === asset);
      return {
        asset,
        inPlay: sum(mine.filter((e) => e.result === "pending").map((e) => BigInt(e.pool.stake))),
        won: sum(mine.flatMap((e) => (e.paid ? [BigInt(e.paid) - BigInt(e.pool.stake)] : []))),
        burned: sum(mine.filter((e) => e.result === "burned").map((e) => BigInt(e.pool.stake))),
      };
    });
  const activity = activityOf(entries, moves.data ?? []).slice(0, 25);

  async function run(task: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true);
    setMessage(null);
    try {
      await task();
      await Promise.all([refreshBalance(), moves.reload()]);
      setMessage(done);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : failed);
    } finally {
      setBusy(false);
    }
  }
  const drip = (asset: Asset) =>
    run(
      () => api.faucet(address!, asset).catch((err) => Promise.reject(new Error(faucetError(err, asset)))),
      `${asset} is on its way.`,
      "The faucet failed.",
    );
  const trustUsdc = () => run(() => addUsdc(address!), "USDC added. Get some from the faucet.", "Adding USDC failed.");

  async function copy() {
    await navigator.clipboard.writeText(address!);
    setMessage("Address copied.");
  }

  return (
    <>
      <PageHead title="Wallet" />
      <div className="wallet-grid">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <section className="balance-card dark">
            <Topo seed={7} opacity={0.1} />
            <div style={{ position: "relative", display: "grid", gap: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="mono muted">Balance</span>
                <span className="tag signal-tag">Testnet</span>
              </div>
              <div>
                <div className="display" style={{ fontSize: 64 }}>
                  {balances === null ? "—" : money(balances.XLM)}
                </div>
                <div className="mono muted">{balances === null ? "Not funded" : "XLM"}</div>
              </div>
              {balances?.USDC != null && (
                <div>
                  <div className="display" style={{ fontSize: 36 }}>
                    {money(balances.USDC)}
                  </div>
                  <div className="mono muted">USDC</div>
                </div>
              )}
              <button className="address mono" onClick={copy} aria-label="Copy address">
                {address.slice(0, 6)}…{address.slice(-6)}
                <CopyIcon />
              </button>
              <div className="balance-actions">
                {!demo && (
                  <button className="btn light" onClick={() => drip("XLM")} disabled={busy}>
                    {busy ? "…" : balances === null ? "Get 10,000 XLM" : "Get 100 XLM"}
                  </button>
                )}
                {!demo && balances !== null &&
                  (balances.USDC === null ? (
                    <button className="btn light" onClick={trustUsdc} disabled={busy}>
                      Add USDC
                    </button>
                  ) : (
                    <button className="btn light" onClick={() => drip("USDC")} disabled={busy}>
                      Get 10 USDC
                    </button>
                  ))}
                <a className="btn ghost" href={`${config.explorer}/account/${address}`} target="_blank" rel="noreferrer">
                  Explorer
                </a>
              </div>
            </div>
          </section>
          {message && <p className="notice" style={{ margin: 0 }}>{message}</p>}

          {demo ? (
            <div className="phone-row">
              <span className="dot" />
              <span>
                <span className="mono muted">iPhone</span>
                <b>Simulated for the demo</b>
              </span>
            </div>
          ) : (
            <Link className="phone-row" to="/app/link">
              <span className={linked ? "dot" : "dot idle"} />
              <span>
                <span className="mono muted">iPhone</span>
                <b>{linked ? "Linked" : "Not linked yet"}</b>
              </span>
              <span className="mono">{linked ? "Manage" : "Link iPhone"} →</span>
            </Link>
          )}

          {totals.map(({ asset, inPlay, won, burned }) => (
            <section key={asset} className="wallet-summary" aria-label={`Totals in ${asset}`}>
              <Stat label={`In play · ${asset}`} value={moneyWhole(inPlay)} />
              <Stat label={`Won · ${asset}`} value={`+${moneyWhole(won)}`} tone="gain" />
              <Stat label={`Burned · ${asset}`} value={`${burned > 0n ? "−" : ""}${moneyWhole(burned)}`} tone={burned > 0n ? "loss" : undefined} />
            </section>
          ))}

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
            {demo ? "Exit demo" : "Disconnect"}
          </button>
        </div>

        <section aria-label="Activity">
          <div className="activity-head">
            <h2 className="display">Activity</h2>
            <Link className="mono link" to="/app/history">
              All oaths →
            </Link>
          </div>
          {activity.length === 0 && <p className="muted">No activity yet.</p>}
          <ActivityList items={activity} />
        </section>
      </div>
    </>
  );
}

/** Whole amounts drop the decimals, as on the phone. */
function moneyWhole(stroops: bigint): string {
  return money(stroops, stroops % 10_000_000n === 0n ? 0 : 2);
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "gain" | "loss" }) {
  return (
    <div>
      <div className={tone ? `display ${tone}` : "display"}>{value}</div>
      <div className="mono muted">{label}</div>
    </div>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <rect x="4.5" y="4.5" width="8" height="8" rx="1.5" />
      <path d="M9.5 2.5v-.2A1.3 1.3 0 0 0 8.2 1H2.3A1.3 1.3 0 0 0 1 2.3v5.9a1.3 1.3 0 0 0 1.3 1.3h.2" />
    </svg>
  );
}

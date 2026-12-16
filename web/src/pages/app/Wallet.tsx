import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Topo } from "../../components/Topo";
import type { Entry } from "../../lib/api";
import { config } from "../../lib/config";
import { xlm } from "../../lib/format";
import { usePoll } from "../../lib/hooks";
import { type Transfer, fundWithFriendbot, transfers } from "../../lib/stellar";
import { ThemeSwitch } from "../../lib/theme";
import { useWallet } from "../../lib/wallet";
import { PageHead, useAccount } from "./shared";

type Kind = Transfer["kind"] | "staked" | "payout" | "burned";

interface Activity {
  id: string;
  kind: Kind;
  date: number;
  /** Signed change in stroops; zero for a burn, whose stake already left with the commit. */
  amount: bigint;
  pool?: string;
}

const TITLES: Record<Kind, string> = {
  funded: "Funded",
  received: "Received",
  sent: "Sent",
  staked: "Staked",
  payout: "Payout",
  burned: "Burned",
};

/** Stakes, payouts and burns from pools, merged with plain transfers, newest first. */
function activityOf(entries: Entry[], moves: Transfer[]): Activity[] {
  const items: Activity[] = [...moves];
  for (const e of entries) {
    const { pool } = e;
    items.push({ id: `stake-${pool.id}`, kind: "staked", date: e.committedAt ?? pool.opensAt, amount: -BigInt(pool.stake), pool: pool.name });
    if (e.paid) items.push({ id: `paid-${pool.id}`, kind: "payout", date: pool.settlesAt, amount: BigInt(e.paid), pool: pool.name });
    else if (e.result === "burned") items.push({ id: `burn-${pool.id}`, kind: "burned", date: pool.settlesAt, amount: 0n, pool: pool.name });
  }
  return items.sort((a, b) => b.date - a.date);
}

const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);

export function Wallet() {
  const { address, balance, refreshBalance, disconnect } = useWallet();
  const navigate = useNavigate();
  const account = useAccount();
  const moves = usePoll(address ? () => transfers(address) : null, 30_000, [address]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  if (!address) return null;

  const entries = account.data?.entries ?? [];
  const linked = account.data?.linked ?? false;
  const inPlay = sum(entries.filter((e) => e.result === "pending").map((e) => BigInt(e.pool.stake)));
  const won = sum(entries.flatMap((e) => (e.paid ? [BigInt(e.paid) - BigInt(e.pool.stake)] : [])));
  const burned = sum(entries.filter((e) => e.result === "burned").map((e) => BigInt(e.pool.stake)));
  const activity = activityOf(entries, moves.data ?? []).slice(0, 25);

  async function fund() {
    setBusy(true);
    setMessage(null);
    try {
      await fundWithFriendbot(address!);
      await Promise.all([refreshBalance(), moves.reload()]);
      setMessage("Funded.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Funding failed.");
    } finally {
      setBusy(false);
    }
  }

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
                  {balance === null ? "—" : xlm(balance)}
                </div>
                <div className="mono muted">{balance === null ? "Not funded" : "XLM"}</div>
              </div>
              <button className="address mono" onClick={copy} aria-label="Copy address">
                {address.slice(0, 6)}…{address.slice(-6)}
                <CopyIcon />
              </button>
              <div className="balance-actions">
                <button className="btn light" onClick={fund} disabled={busy}>
                  {busy ? "…" : "Get XLM"}
                </button>
                <a className="btn ghost" href={`${config.explorer}/account/${address}`} target="_blank" rel="noreferrer">
                  Explorer
                </a>
              </div>
            </div>
          </section>
          {message && <p className="notice" style={{ margin: 0 }}>{message}</p>}

          <Link className="phone-row" to="/app/link">
            <span className={linked ? "dot" : "dot idle"} />
            <span>
              <span className="mono muted">iPhone</span>
              <b>{linked ? "Linked" : "Not linked yet"}</b>
            </span>
            <span className="mono">{linked ? "Manage" : "Link iPhone"} →</span>
          </Link>

          <section className="wallet-summary" aria-label="Totals">
            <Stat label="In play" value={xlmWhole(inPlay)} />
            <Stat label="Won" value={`+${xlmWhole(won)}`} signal />
            <Stat label="Burned" value={`${burned > 0n ? "−" : ""}${xlmWhole(burned)}`} />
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

        <section aria-label="Activity">
          <div className="activity-head">
            <h2 className="display">Activity</h2>
            <Link className="mono link" to="/app/history">
              All oaths →
            </Link>
          </div>
          {activity.length === 0 && <p className="muted">No activity yet.</p>}
          <ul className="activity">
            {activity.map((item) => (
              <li key={item.id}>
                <span className={`activity-icon ${item.kind}`}>
                  <ActivityIcon kind={item.kind} />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{TITLES[item.kind]}</b>
                  <span className="mono muted">
                    {[item.pool, new Date(item.date * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className={item.kind === "payout" ? "amount signal" : "amount"}>
                  {item.kind === "burned" ? "Lost" : `${item.amount > 0n ? "+" : "−"}${xlm(item.amount < 0n ? -item.amount : item.amount)}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

/** Whole amounts drop the decimals, as on the phone. */
function xlmWhole(stroops: bigint): string {
  return xlm(stroops, stroops % 10_000_000n === 0n ? 0 : 2);
}

function Stat({ label, value, signal = false }: { label: string; value: string; signal?: boolean }) {
  return (
    <div>
      <div className={signal ? "display signal" : "display"}>{value}</div>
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

const ICONS: Record<Kind, string> = {
  funded: "M8 1.5C6 4.4 4 6.6 4 9.3a4 4 0 0 0 8 0c0-2.7-2-4.9-4-7.8Z",
  received: "M12 4 4.5 11.5M4 6v6h6",
  sent: "M4 12l7.5-7.5M6 4h6v6",
  staked: "M5 7V5a3 3 0 0 1 6 0v2h.5A1.5 1.5 0 0 1 13 8.5v5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13.5v-5A1.5 1.5 0 0 1 4.5 7H5Zm1.6 0h2.8V5a1.4 1.4 0 0 0-2.8 0v2Z",
  payout: "m3 8.5 3.2 3L13 4.5",
  burned: "M8 1c.4 2.6 4.5 4.6 4.5 8.5A4.5 4.5 0 0 1 8 14a4.5 4.5 0 0 1-4.5-4.5c0-1.9 1-3.2 2-4 .1 1.3.7 2.3 1.6 2.6C6.6 5.6 7.4 3 8 1Z",
};

function ActivityIcon({ kind }: { kind: Kind }) {
  const filled = kind === "funded" || kind === "staked" || kind === "burned";
  return (
    <svg
      viewBox="0 0 16 16"
      width="15"
      height="15"
      aria-hidden="true"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[kind]} />
    </svg>
  );
}

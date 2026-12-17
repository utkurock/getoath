import type { Asset, Entry } from "../../lib/api";
import { money } from "../../lib/format";
import type { Transfer } from "../../lib/stellar";

type Kind = Transfer["kind"] | "staked" | "payout" | "burned";

export interface Activity {
  id: string;
  kind: Kind;
  date: number;
  /** Signed change in stroops; zero for a burn, whose stake already left with the commit. */
  amount: bigint;
  asset: Asset;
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
export function activityOf(entries: Entry[], moves: Transfer[]): Activity[] {
  const items: Activity[] = [...moves];
  for (const e of entries) {
    const { pool } = e;
    const { asset, name } = pool;
    items.push({ id: `stake-${pool.id}`, kind: "staked", date: e.committedAt ?? pool.opensAt, amount: -BigInt(pool.stake), asset, pool: name });
    if (e.paid) items.push({ id: `paid-${pool.id}`, kind: "payout", date: pool.settlesAt, amount: BigInt(e.paid), asset, pool: name });
    else if (e.result === "burned") items.push({ id: `burn-${pool.id}`, kind: "burned", date: pool.settlesAt, amount: 0n, asset, pool: name });
  }
  return items.sort((a, b) => b.date - a.date);
}

/** Money in is green, a burned stake red; stakes and transfers out stay plain. */
const TONES: Partial<Record<Kind, string>> = { funded: "gain", received: "gain", payout: "gain", burned: "loss" };

export function ActivityList({ items }: { items: Activity[] }) {
  return (
    <ul className="activity">
      {items.map((item) => (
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
          <span className={`amount ${TONES[item.kind] ?? ""}`}>
            {item.kind === "burned"
              ? "Lost"
              : `${item.amount > 0n ? "+" : "−"}${money(item.amount < 0n ? -item.amount : item.amount)}${item.asset === "XLM" ? "" : ` ${item.asset}`}`}
          </span>
        </li>
      ))}
    </ul>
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

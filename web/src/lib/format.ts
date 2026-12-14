const STROOPS = 10_000_000n;

/** Formats a stroop amount (string or bigint) as XLM. */
export function xlm(stroops: string | bigint, decimals = 2): string {
  const v = BigInt(stroops);
  const sign = v < 0n ? "-" : "";
  const abs = v < 0n ? -v : v;
  const whole = abs / STROOPS;
  const frac = Number(abs % STROOPS) / Number(STROOPS);
  const n = Number(whole) + frac;
  return sign + n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Whole-XLM amounts drop the decimals: 6400 → "6,400". */
export function xlmShort(stroops: string | bigint): string {
  const v = BigInt(stroops);
  return v % STROOPS === 0n ? Number(v / STROOPS).toLocaleString("en-US") : xlm(v);
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function km(meters: number): string {
  return (meters / 1000).toFixed(2);
}

export function goalText(kind: string, goal: number): string {
  return kind === "steps" ? `${goal.toLocaleString("en-US")} steps` : `${km(goal)} km`;
}

export function goalBadge(kind: string, goal: number): string {
  return `${Math.round(goal / 1000)}K`;
}

export const KIND_LABEL: Record<string, string> = {
  run: "Run",
  walk: "Walk",
  run_walk: "Run / walk",
  steps: "Steps",
};

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function ago(unix: number | null | undefined, now = Date.now() / 1000): string {
  if (!unix) return "never";
  const s = Math.max(0, Math.floor(now - unix));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

import { config } from "./config";

export type Asset = "XLM" | "USDC";

export interface Pool {
  /** The API's id. USDC pools have ids of their own, above a billion. */
  id: number;
  /** What the pool stakes; each asset has its own pool contract. */
  asset: Asset;
  contractId: string;
  /** The pool's id in its contract. */
  chainId: number;
  name: string;
  kind: "run" | "walk" | "run_walk" | "steps";
  goal: number;
  stake: string;
  opensAt: number;
  closesAt: number;
  settlesAt: number;
  feeBps: number;
  committed: number;
  finished: number;
  pot: string;
  share: string;
  status: "upcoming" | "open" | "proving" | "settled";
}

export interface Entry {
  poolId: number;
  state: "committed" | "finished" | "paid";
  paid: string | null;
  committedAt: number | null;
  result: "pending" | "kept" | "burned";
  pool: Pool;
  /** The demo account's simulated history (lib/demo.ts); never from the API. */
  simulated?: true;
}

/** Someone in a pool, as GET /pools/:id/entries lists them. */
export interface Entrant {
  address: string;
  paid: string | null;
  committedAt: number | null;
  result: "pending" | "kept" | "burned";
}

export interface Account {
  address: string;
  linked: boolean;
  entries: Entry[];
}

export interface Live {
  device: { linkedAt: number; lastSeen: number | null } | null;
  progress: { poolId: number; meters: number; steps: number; updatedAt: number }[];
  lastProofAt: number | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function request<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const res = await fetch(config.apiUrl + path, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? "request_failed");
  return body as T;
}

export const api = {
  pools: () => request<{ now: number; pools: Pool[] }>("/pools"),
  pool: (id: number) => request<Pool>(`/pools/${id}`),
  poolEntries: (id: number) => request<{ entries: Entrant[] }>(`/pools/${id}/entries`),
  /** Testnet XLM or USDC for an account, once a day each. */
  faucet: (address: string, asset: Asset) =>
    request<{ asset: Asset; amount: string; hash: string | null }>("/faucet", { method: "POST", body: JSON.stringify({ address, asset }) }),
  /** The testnet crowd's demo account. */
  demo: () => request<{ address: string }>("/demo"),
  /** Puts the demo account in an open XLM pool; the house signs for it. */
  demoJoin: (poolId: number) => request<{ hash: string }>("/demo/join", { method: "POST", body: JSON.stringify({ poolId }) }),
  account: (address: string) => request<Account>(`/accounts/${address}`),
  live: (address: string, token: string) => request<Live>(`/accounts/${address}/live`, { token }),
  createPairing: (address: string) =>
    request<{ id: string; secret: string; expiresAt: number; uri: string }>("/pairings", {
      method: "POST",
      body: JSON.stringify({ address }),
    }),
  pairing: (id: string, secret: string) =>
    request<{ status: "waiting" | "linked" | "expired"; session?: string | null }>(`/pairings/${id}`, { token: secret }),
};

/** What a failed demo commit means, in words. */
export function demoJoinError(err: unknown): string {
  const code = err instanceof ApiError ? err.code : null;
  if (code === "one_pool_a_day" || code === "already_in") return "The demo account is already in a pool today. One pool a day.";
  if (code === "not_open") return "This pool is not open.";
  return "The demo account could not join. Try again later.";
}

/** What a faucet request that failed means, in words. */
export function faucetError(err: unknown, asset: Asset): string {
  const code = err instanceof ApiError ? err.code : null;
  if (code === "once_a_day") return `This account already got ${asset} today. Come back tomorrow.`;
  if (code === "no_trustline") return "Add USDC to the wallet first; then the faucet can send it.";
  if (code === "no_liquidity") return "The testnet DEX has no USDC to buy right now. Try Circle's faucet.";
  if (code === "bad_request") return "That is not a Stellar account address.";
  return "The faucet is unavailable. Try again later.";
}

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
  /** The testnet crowd's demo account. */
  demo: () => request<{ address: string }>("/demo"),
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

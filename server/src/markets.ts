import type { Chain } from "./chain.js";

/** What a pool contract stakes. Each asset has a contract of its own. */
export type Asset = "XLM" | "USDC";

/**
 * Both contracts number their pools from 0, so the API gives each asset a range of its own:
 * XLM pools keep the contract's ids, USDC pools start at a billion. Every table, route and
 * phone request uses these API ids; only calls to a contract use the contract's own id.
 */
const OFFSET: Record<Asset, number> = { XLM: 0, USDC: 1_000_000_000 };
const RANGE = 1_000_000_000;

/** Where the indexer keeps its place in each contract's events. */
const CURSOR: Record<Asset, string> = { XLM: "events_cursor", USDC: "events_cursor_usdc" };

export interface Market {
  asset: Asset;
  chain: Chain;
  /** Ledger to start reading the contract's events from. */
  startLedger: number;
}

export function poolKey(market: Market, chainId: number): number {
  return OFFSET[market.asset] + chainId;
}

export function cursorKey(market: Market): string {
  return CURSOR[market.asset];
}

/** API ids of the market's pools: `id >= from and id < to`. */
export function poolRange(market: Market): { from: number; to: number } {
  return { from: OFFSET[market.asset], to: OFFSET[market.asset] + RANGE };
}

/** The market a pool belongs to and its id in that contract, or undefined for an id no market covers. */
export function locate(markets: Market[], poolId: number): { market: Market; chainId: number } | undefined {
  const market = markets.find((m) => poolId >= poolRange(m).from && poolId < poolRange(m).to);
  return market && { market, chainId: poolId - OFFSET[market.asset] };
}

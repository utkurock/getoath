import type { StellarWalletsKit as Kit } from "@creit.tech/stellar-wallets-kit/sdk";
import { config } from "./config";

/**
 * Stellar Wallets Kit, for Varial (formerly Freighter), xBull, Lobstr, Albedo and the other Stellar
 * wallets. The site draws its own wallet picker, so the kit's modal and theme are never used.
 */
let loading: Promise<typeof Kit> | null = null;

/** Loads the kit on first use, so pages that never connect a wallet never download it. */
export function walletKit(): Promise<typeof Kit> {
  loading ??= Promise.all([
    import("@creit.tech/stellar-wallets-kit/sdk"),
    import("@creit.tech/stellar-wallets-kit/modules/utils"),
  ]).then(([{ StellarWalletsKit }, { defaultModules }]) => {
    StellarWalletsKit.init({
      modules: defaultModules(),
      network: config.networkPassphrase as Parameters<typeof StellarWalletsKit.setNetwork>[0],
    });
    return StellarWalletsKit;
  });
  return loading;
}

/** The kit rejects with plain { code, message } objects; turn them into Errors. */
export function walletError(err: unknown, fallback: string): Error {
  if (err instanceof Error) return err;
  const message = (err as { message?: unknown } | null)?.message;
  return new Error(typeof message === "string" && message ? message : fallback);
}

import type { AttestEnvironment } from "./appattest.js";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env ${name}`);
  return value;
}

export interface Config {
  port: number;
  webOrigins: string[];
  dbPath: string;
  rpcUrl: string;
  horizonUrl: string;
  networkPassphrase: string;
  contractId: string;
  startLedger: number;
  /** The USDC pool contract, when one is deployed. */
  usdc: { contractId: string; startLedger: number } | null;
  adminSecret: string;
  verifierSecret: string;
  appAttest: AppAttestConfig;
  /** Secret the testnet crowd's wallets and the faucet's key are derived from; neither runs when unset. */
  crowdSeed: string | null;
}

export interface AppAttestConfig {
  /** "required": every phone must pass App Attest. "optional": attested phones are held to it, others are let in. */
  mode: "required" | "optional";
  /** `<TEAM_ID>.<bundle id>`, or null when no team is configured. */
  appId: string | null;
  environment: AttestEnvironment;
}

function appAttestConfig(): AppAttestConfig {
  const mode = process.env.APP_ATTEST ?? "required";
  if (mode !== "required" && mode !== "optional") throw new Error("APP_ATTEST must be required or optional");
  const environment = process.env.APP_ATTEST_ENV ?? "production";
  if (environment !== "production" && environment !== "development") {
    throw new Error("APP_ATTEST_ENV must be production or development");
  }
  const team = process.env.APPLE_TEAM_ID;
  if (mode === "required" && !team) throw new Error("APP_ATTEST=required needs APPLE_TEAM_ID");
  const bundle = process.env.APP_BUNDLE_ID ?? "run.getoath.app";
  return { mode, appId: team ? `${team}.${bundle}` : null, environment };
}

export function loadConfig(): Config {
  return {
    port: Number(process.env.PORT ?? 8787),
    webOrigins: (process.env.WEB_ORIGINS ?? "https://getoath.run").split(",").map((s) => s.trim()).filter(Boolean),
    dbPath: process.env.DB_PATH ?? "./oath.db",
    rpcUrl: process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org",
    horizonUrl: process.env.STELLAR_HORIZON_URL ?? "https://horizon-testnet.stellar.org",
    networkPassphrase: process.env.STELLAR_NETWORK_PASSPHRASE ?? "Test SDF Network ; September 2015",
    contractId: required("POOL_CONTRACT_ID"),
    startLedger: Number(required("POOL_START_LEDGER")),
    usdc: process.env.USDC_POOL_CONTRACT_ID
      ? { contractId: process.env.USDC_POOL_CONTRACT_ID, startLedger: Number(required("USDC_POOL_START_LEDGER")) }
      : null,
    adminSecret: required("ADMIN_SECRET"),
    verifierSecret: required("VERIFIER_SECRET"),
    appAttest: appAttestConfig(),
    crowdSeed: process.env.CROWD_SEED || null,
  };
}

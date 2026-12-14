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
  networkPassphrase: string;
  contractId: string;
  startLedger: number;
  adminSecret: string;
  verifierSecret: string;
}

export function loadConfig(): Config {
  return {
    port: Number(process.env.PORT ?? 8787),
    webOrigins: (process.env.WEB_ORIGINS ?? "https://getoath.run").split(",").map((s) => s.trim()).filter(Boolean),
    dbPath: process.env.DB_PATH ?? "./oath.db",
    rpcUrl: process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org",
    networkPassphrase: process.env.STELLAR_NETWORK_PASSPHRASE ?? "Test SDF Network ; September 2015",
    contractId: required("POOL_CONTRACT_ID"),
    startLedger: Number(required("POOL_START_LEDGER")),
    adminSecret: required("ADMIN_SECRET"),
    verifierSecret: required("VERIFIER_SECRET"),
  };
}

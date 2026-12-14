const env = import.meta.env;

export const config = {
  apiUrl: env.VITE_API_URL ?? "http://localhost:8787",
  contractId: env.VITE_POOL_CONTRACT_ID ?? "",
  rpcUrl: env.VITE_STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org",
  horizonUrl: env.VITE_HORIZON_URL ?? "https://horizon-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  testflightUrl: env.VITE_TESTFLIGHT_URL || "",
  explorer: "https://stellar.expert/explorer/testnet",
  feePercent: 10,
};

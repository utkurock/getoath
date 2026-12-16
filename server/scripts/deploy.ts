/**
 * Deploys the pool contract to Stellar testnet and writes server/.env.
 *
 *   stellar contract build --manifest-path ../contracts/Cargo.toml
 *   npm run deploy
 *
 * Reuses ADMIN_SECRET / VERIFIER_SECRET / TREASURY_ADDRESS from an existing .env,
 * otherwise creates and funds fresh testnet keys.
 *
 *   npm run deploy -- --usdc
 *
 * Deploys a second contract, staking Circle's testnet USDC, with the same admin and verifier.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Asset, Keypair } from "@stellar/stellar-sdk";
import { PASSPHRASE, RPC_URL, USDC, deployPool, fund, holdsUsdc, poolWasm, server, trustUsdc } from "./testnet.js";

const FEE_BPS = 1_000; // 10% of missed stakes
const PROOF_WINDOW = 30 * 60; // seconds after close to submit proofs
const USDC_POOLS = process.argv.includes("--usdc");
const WASM = resolve(process.argv.slice(2).find((a) => a.endsWith(".wasm")) ?? "../contracts/target/wasm32v1-none/release/oath_pool.wasm");
const ENV = resolve(".env");

function readEnv(): Record<string, string> {
  if (!existsSync(ENV)) return {};
  return Object.fromEntries(
    readFileSync(ENV, "utf8")
      .split("\n")
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}

async function main() {
  const wasm = await poolWasm(WASM);
  const env = readEnv();
  const admin = env.ADMIN_SECRET ? Keypair.fromSecret(env.ADMIN_SECRET) : Keypair.random();
  const verifier = env.VERIFIER_SECRET ? Keypair.fromSecret(env.VERIFIER_SECRET) : Keypair.random();
  await Promise.all([fund(admin), fund(verifier)]);

  let next: Record<string, string>;
  if (USDC_POOLS) {
    if (!env.ADMIN_SECRET || !env.POOL_CONTRACT_ID) throw new Error("Deploy the XLM pools first: npm run deploy");
    // The treasury takes the fee in USDC, so it needs a trustline. A new one is made when none is set.
    let treasury = env.USDC_TREASURY_ADDRESS;
    if (!treasury) {
      const account = Keypair.random();
      await fund(account);
      await trustUsdc(account);
      treasury = account.publicKey();
    }
    if (!(await holdsUsdc(treasury))) throw new Error(`USDC_TREASURY_ADDRESS ${treasury} has no USDC trustline`);

    console.log("deploying USDC contract…");
    const contractId = await deployPool({ wasm, asset: USDC, admin, verifier, treasury, feeBps: FEE_BPS, proofWindow: PROOF_WINDOW });
    const { sequence } = await server.getLatestLedger();
    next = { ...env, USDC_POOL_CONTRACT_ID: contractId, USDC_POOL_START_LEDGER: String(sequence - 10), USDC_TREASURY_ADDRESS: treasury };
    console.log(`\ncontract   ${contractId}  (USDC)`);
    console.log(`treasury   ${treasury}`);
  } else {
    const treasury = env.TREASURY_ADDRESS ?? Keypair.random().publicKey();
    if (!env.TREASURY_ADDRESS) await fund(Keypair.fromPublicKey(treasury));

    console.log("deploying contract…");
    const contractId = await deployPool({ wasm, asset: Asset.native(), admin, verifier, treasury, feeBps: FEE_BPS, proofWindow: PROOF_WINDOW });
    const { sequence } = await server.getLatestLedger();
    next = {
      WEB_ORIGINS: "https://getoath.run,http://localhost:5173",
      ...env,
      STELLAR_RPC_URL: RPC_URL,
      STELLAR_NETWORK_PASSPHRASE: PASSPHRASE,
      POOL_CONTRACT_ID: contractId,
      POOL_START_LEDGER: String(sequence - 10),
      ADMIN_SECRET: admin.secret(),
      VERIFIER_SECRET: verifier.secret(),
      TREASURY_ADDRESS: treasury,
    };
    console.log(`\ncontract   ${contractId}`);
    console.log(`treasury   ${treasury}`);
  }
  writeFileSync(ENV, Object.entries(next).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });

  console.log(`admin      ${admin.publicKey()}`);
  console.log(`verifier   ${verifier.publicKey()}`);
  console.log(`\nwrote ${ENV}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

/**
 * Upgrades the live pool contracts (XLM, and USDC when configured) to the local build.
 *
 *   stellar contract build --manifest-path ../contracts/Cargo.toml
 *   npm run upgrade
 *
 * Reads ADMIN_SECRET, POOL_CONTRACT_ID and USDC_POOL_CONTRACT_ID from the environment (.env).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { upgradePool } from "./testnet.js";

const WASM = resolve(process.argv.slice(2).find((a) => a.endsWith(".wasm")) ?? "../contracts/target/wasm32v1-none/release/oath_pool.wasm");

function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env ${name}`);
  return value;
}

async function main() {
  const wasm = readFileSync(WASM);
  const admin = Keypair.fromSecret(need("ADMIN_SECRET"));
  const contracts = [need("POOL_CONTRACT_ID"), process.env.USDC_POOL_CONTRACT_ID].filter((id): id is string => Boolean(id));
  for (const id of contracts) {
    await upgradePool(admin, id, wasm);
    console.log(`upgraded ${id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * Deploys the pool contract to Stellar testnet and writes server/.env.
 *
 *   stellar contract build --manifest-path ../contracts/Cargo.toml
 *   npm run deploy
 *
 * Reuses ADMIN_SECRET / VERIFIER_SECRET / TREASURY_ADDRESS from an existing .env,
 * otherwise creates and funds fresh testnet keys.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const RPC_URL = process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const PASSPHRASE = "Test SDF Network ; September 2015";
const FEE_BPS = 1_000; // 10% of missed stakes
const PROOF_WINDOW = 30 * 60; // seconds after close to submit proofs
const WASM = resolve(process.argv[2] ?? "../contracts/target/wasm32v1-none/release/oath_pool.wasm");
const ENV = resolve(".env");

const server = new rpc.Server(RPC_URL);

function readEnv(): Record<string, string> {
  if (!existsSync(ENV)) return {};
  return Object.fromEntries(
    readFileSync(ENV, "utf8")
      .split("\n")
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}

async function fund(kp: Keypair) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!res.ok && res.status !== 400) throw new Error(`friendbot ${res.status}`);
}

async function submit(signer: Keypair, op: xdr.Operation) {
  const account = await server.getAccount(signer.publicKey());
  const raw = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(op)
    .setTimeout(120)
    .build();
  const tx = await server.prepareTransaction(raw);
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw new Error(`send ${sent.status}`);
  const res = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1000 });
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`tx ${sent.hash} ${res.status}`);
  return scValToNative(res.returnValue!);
}

async function main() {
  if (!existsSync(WASM)) throw new Error(`Build the contract first: ${WASM} not found`);
  const env = readEnv();
  const admin = env.ADMIN_SECRET ? Keypair.fromSecret(env.ADMIN_SECRET) : Keypair.random();
  const verifier = env.VERIFIER_SECRET ? Keypair.fromSecret(env.VERIFIER_SECRET) : Keypair.random();
  const treasury = env.TREASURY_ADDRESS ?? Keypair.random().publicKey();
  await Promise.all([fund(admin), fund(verifier)]);
  if (!env.TREASURY_ADDRESS) await fund(Keypair.fromPublicKey(treasury));

  console.log("uploading wasm…");
  const wasmHash = (await submit(admin, Operation.uploadContractWasm({ wasm: readFileSync(WASM) }))) as Buffer;

  console.log("creating contract…");
  const token = Asset.native().contractId(PASSPHRASE);
  const contractId = (await submit(
    admin,
    Operation.createCustomContract({
      address: new Address(admin.publicKey()),
      wasmHash,
      salt: randomBytes(32),
      constructorArgs: [
        new Address(admin.publicKey()).toScVal(),
        new Address(verifier.publicKey()).toScVal(),
        new Address(treasury).toScVal(),
        new Address(token).toScVal(),
        nativeToScVal(FEE_BPS, { type: "u32" }),
        nativeToScVal(PROOF_WINDOW, { type: "u64" }),
      ],
    }),
  )) as string;
  const { sequence } = await server.getLatestLedger();

  const next = {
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
  writeFileSync(ENV, Object.entries(next).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });

  console.log(`\ncontract   ${contractId}`);
  console.log(`admin      ${admin.publicKey()}`);
  console.log(`verifier   ${verifier.publicKey()}`);
  console.log(`treasury   ${treasury}`);
  console.log(`\nwrote ${ENV}`);
  console.log(`web:  VITE_POOL_CONTRACT_ID=${contractId}`);
  console.log(`ios:  OATH_POOL_CONTRACT_ID = ${contractId}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

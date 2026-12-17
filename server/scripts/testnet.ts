/** Testnet helpers shared by the deploy and demo scripts. */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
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

export const RPC_URL = process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
export const PASSPHRASE = "Test SDF Network ; September 2015";
export const server = new rpc.Server(RPC_URL);

/** Circle's USDC on testnet. */
export const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

export async function fund(kp: Keypair) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!res.ok && res.status !== 400) throw new Error(`friendbot ${res.status}`);
}

async function submit(signer: Keypair, op: xdr.Operation, contract = true) {
  const account = await server.getAccount(signer.publicKey());
  const raw = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(op)
    .setTimeout(120)
    .build();
  const tx = contract ? await server.prepareTransaction(raw) : raw;
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw new Error(`send ${sent.status}`);
  const res = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1000 });
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`tx ${sent.hash} ${res.status}`);
  return res.returnValue ? scValToNative(res.returnValue) : undefined;
}

/** Lets the account hold USDC. */
export async function trustUsdc(account: Keypair) {
  await submit(account, Operation.changeTrust({ asset: USDC }), false);
}

export async function holdsUsdc(address: string): Promise<boolean> {
  const res = await fetch(`https://horizon-testnet.stellar.org/accounts/${address}`);
  if (!res.ok) return false;
  const { balances } = (await res.json()) as { balances: { asset_code?: string; asset_issuer?: string }[] };
  return balances.some((b) => b.asset_code === USDC.code && b.asset_issuer === USDC.issuer);
}

/** The built contract, or the code of a deployed one when there is no local build. */
export async function poolWasm(path: string, fallbackContractId?: string): Promise<Buffer> {
  if (existsSync(path)) return readFileSync(path);
  if (!fallbackContractId) throw new Error(`Build the contract first: ${path} not found`);
  return Buffer.from(await server.getContractWasmByContractId(fallbackContractId));
}

export interface PoolDeploy {
  wasm: Buffer;
  /** What the pools stake. The treasury must be able to hold it. */
  asset: Asset;
  admin: Keypair;
  verifier: Keypair;
  treasury: string;
  feeBps: number;
  /** Seconds after a pool closes during which finishes can still be attested. */
  proofWindow: number;
}

/** Puts new code under a deployed pool contract; its pools, entries and balance stay. */
export async function upgradePool(admin: Keypair, contractId: string, wasm: Buffer): Promise<void> {
  const wasmHash = (await submit(admin, Operation.uploadContractWasm({ wasm }))) as Buffer;
  await submit(admin, Operation.invokeContractFunction({ contract: contractId, function: "upgrade", args: [xdr.ScVal.scvBytes(wasmHash)] }));
}

/** Uploads the pool contract and creates an instance staking `asset`. Returns its id. */
export async function deployPool(d: PoolDeploy): Promise<string> {
  const wasmHash = (await submit(d.admin, Operation.uploadContractWasm({ wasm: d.wasm }))) as Buffer;
  const token = d.asset.contractId(PASSPHRASE);
  return (await submit(
    d.admin,
    Operation.createCustomContract({
      address: new Address(d.admin.publicKey()),
      wasmHash,
      salt: randomBytes(32),
      constructorArgs: [
        new Address(d.admin.publicKey()).toScVal(),
        new Address(d.verifier.publicKey()).toScVal(),
        new Address(d.treasury).toScVal(),
        new Address(token).toScVal(),
        nativeToScVal(d.feeBps, { type: "u32" }),
        nativeToScVal(d.proofWindow, { type: "u64" }),
      ],
    }),
  )) as string;
}

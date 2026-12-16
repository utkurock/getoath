/**
 * Plays one whole pool on Stellar testnet without an iPhone: commit → proof → payout.
 *
 *   npm run demo
 *
 * Deploys a fresh pool contract with a 30-second proof window and opens a two-minute pool of
 * 60 steps for 10 XLM. Two people link a simulated phone, commit, and send signed step summaries
 * to the real API (run in process with APP_ATTEST=optional, as for the simulator). Ada walks 60
 * steps and is attested on-chain; Bo claims 20,000 steps in a few seconds and is turned down.
 * When the pool settles the keeper pays Ada back the stake plus Bo's, less the 10% fee.
 *
 * Needs only Node and the network: it uses the local contract build when there is one,
 * otherwise the code of the deployed OATH contract.
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { resolve } from "node:path";
import { Asset, Keypair } from "@stellar/stellar-sdk";
import { createApp } from "../src/app.js";
import { Chain, ContractError, Kind, arg } from "../src/chain.js";
import { openDb } from "../src/db.js";
import { syncEvents } from "../src/indexer.js";
import { settlePools } from "../src/keeper.js";
import type { Market } from "../src/markets.js";
import { PASSPHRASE, RPC_URL, deployPool, fund, poolWasm, server } from "./testnet.js";

const LIVE_CONTRACT = "CAYVFWUYRVWTOQNZYRVNU3AGAECD67CUUMKSLY6MZAIYJ2II5R6L25OC";
const WASM = resolve("../contracts/target/wasm32v1-none/release/oath_pool.wasm");
const STROOPS = 10_000_000n;
const STAKE = 10n * STROOPS;
const GOAL = 60;
const POOL_SECONDS = 120;
const PROOF_WINDOW = 30;
/** Long enough that 60 steps stay under the API's cadence limit. */
const WALK_SECONDS = 30;

const explorer = (kind: "tx" | "contract" | "account", id: string) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;
const xlm = (stroops: bigint | number | string) => `${(Number(stroops) / Number(STROOPS)).toFixed(2)} XLM`;
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const unix = () => Math.floor(Date.now() / 1000);
const step = (n: number, text: string) => console.log(`\n\x1b[1m${n}. ${text}\x1b[0m`);
const say = (text: string) => console.log(`   ${text}`);

async function waitUntil(t: number, what: string) {
  for (let left = t - unix(); left > 0; left = t - unix()) {
    process.stdout.write(`\r   ${what} in ${left}s   `);
    await sleep(Math.min(left, 1));
  }
  process.stdout.write("\r\x1b[K");
}

/** A Stellar account with a phone: the account key links it, the phone's P-256 key signs what it reports. */
class Person {
  readonly account = Keypair.random();
  private readonly device = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  constructor(readonly name: string) {}

  get address() {
    return this.account.publicKey();
  }

  /** The body of POST /devices/link: the account signs the phone's key (SEP-53). */
  link() {
    const publicKey = this.device.publicKey.export({ format: "der", type: "spki" }).toString("base64");
    const timestamp = unix();
    const message = `oath:link:${this.address}:${publicKey}:${timestamp}`;
    const hash = createHash("sha256").update(`Stellar Signed Message:\n${message}`).digest();
    return { address: this.address, publicKey, timestamp, signature: Buffer.from(this.account.sign(hash)).toString("base64") };
  }

  /** A request signed by the phone, as the app sends it. */
  signed(payload: Record<string, unknown>) {
    const raw = JSON.stringify({ address: this.address, ...payload });
    return { payload: raw, signature: sign("sha256", Buffer.from(raw), this.device.privateKey).toString("base64") };
  }
}

async function main() {
  const db = openDb(":memory:");
  const admin = Keypair.random();
  const verifier = Keypair.random();
  const treasury = Keypair.random();
  const ada = new Person("Ada");
  const bo = new Person("Bo");

  step(1, "Fund testnet accounts and deploy a pool contract");
  await Promise.all([admin, verifier, treasury, ada.account, bo.account].map(fund));
  const wasm = await poolWasm(WASM, LIVE_CONTRACT);
  const contractId = await deployPool({
    wasm,
    asset: Asset.native(),
    admin,
    verifier,
    treasury: treasury.publicKey(),
    feeBps: 1_000,
    proofWindow: PROOF_WINDOW,
  });
  say(`contract  ${explorer("contract", contractId)}`);

  const chain = new Chain(RPC_URL, PASSPHRASE, contractId, verifier.publicKey());
  const { sequence: startLedger } = await server.getLatestLedger();
  const markets: Market[] = [{ asset: "XLM", chain, startLedger }];
  const api = createApp({
    db,
    markets,
    verifier,
    webOrigins: [],
    appAttest: { mode: "optional", appId: null, environment: "development" },
  });
  const post = async (path: string, body: unknown) => {
    const res = await api.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(json)}`);
    return json;
  };

  step(2, `Open a pool: ${GOAL} steps, ${xlm(STAKE)} stake, closes in ${POOL_SECONDS / 60} minutes`);
  const opensAt = unix() - 300;
  const closesAt = unix() + POOL_SECONDS;
  const created = await chain.invoke(
    admin,
    "create_pool",
    arg.str(`Demo ${GOAL} Steps`),
    arg.u32(Kind.Steps),
    arg.u32(GOAL),
    arg.i128(STAKE),
    arg.u64(opensAt),
    arg.u64(closesAt),
  );
  const poolId = Number(created.value);
  say(`pool ${poolId}  ${explorer("tx", created.hash)}`);

  step(3, "Ada and Bo link their phones and commit");
  for (const p of [ada, bo]) await post("/devices/link", p.link());
  say("linked through POST /devices/link (no App Attest, as on a simulator)");
  const commits = await Promise.all(
    [ada, bo].map((p) => chain.invoke(p.account, "commit", arg.address(p.address), arg.u32(poolId))),
  );
  for (const [i, p] of [ada, bo].entries()) say(`${p.name} commits ${xlm(STAKE)}  ${explorer("tx", commits[i]!.hash)}`);

  // The API takes each commit time from the contract's events.
  const committedAt = (p: Person) =>
    (db.prepare("select committed_at from entries where pool_id = ? and address = ?").get(poolId, p.address) as
      | { committed_at: number | null }
      | undefined)?.committed_at;
  while (!committedAt(ada) || !committedAt(bo)) {
    await syncEvents(db, markets[0]!);
    await sleep(2);
  }

  step(4, "Both phones send signed step summaries to POST /proofs");
  const since = Math.max(committedAt(ada)!, committedAt(bo)!);
  await waitUntil(since + WALK_SECONDS, "walking");
  const summary = (from: number, steps: number) => ({
    poolId,
    nonce: randomBytes(16).toString("base64url"),
    startedAt: from,
    endedAt: unix(),
    meters: 0,
    steps,
    splits: [],
    motion: { automotiveSeconds: 0, cyclingSeconds: 0 },
  });
  const cheat = await post("/proofs", bo.signed(summary(committedAt(bo)!, 20_000)));
  say(`Bo claims 20,000 steps      → accepted: ${cheat.accepted}, reason: ${cheat.reason}`);
  const honest = await post("/proofs", ada.signed(summary(committedAt(ada)!, GOAL)));
  say(`Ada reports ${GOAL} steps         → accepted: ${honest.accepted}`);
  say(`attested on-chain  ${explorer("tx", String(honest.txHash))}`);

  step(5, "The pool closes, the proof window ends, the keeper settles");
  const settlesAt = closesAt + PROOF_WINDOW;
  await waitUntil(settlesAt + 5, "settling");
  for (;;) {
    await syncEvents(db, markets[0]!);
    try {
      await settlePools(db, markets, verifier);
      break;
    } catch (err) {
      // The ledger clock can trail this one by a few seconds.
      if (!(err instanceof ContractError && err.code === 9)) throw err;
      await sleep(5);
    }
  }

  const { events } = await chain.events({ startLedger });
  for (const e of events) {
    if (e.name === "paid") say(`${e.topics[1] === ada.address ? "Ada" : e.topics[1]} is paid ${xlm(e.data.amount as bigint)}  ${explorer("tx", e.txHash)}`);
    if (e.name === "swept") say(`treasury gets ${xlm(e.data.amount as bigint)} (10% fee)  ${explorer("tx", e.txHash)}`);
  }
  say(`Bo's ${xlm(STAKE)} stake is burned: split between the finishers and the fee.`);
  console.log(`\nEvery event of the run: ${explorer("contract", contractId)}\n`);
}

main().catch((err) => {
  console.error(`\n${err instanceof Error ? err.message : err}`);
  process.exit(1);
});

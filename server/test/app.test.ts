import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { after, before, mock, test } from "node:test";
import { Keypair, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { type DemoLike, createApp } from "../src/app.js";
import { EntryState, Kind } from "../src/chain.js";
import { now, openDb } from "../src/db.js";
import { FaucetError, type FaucetLike } from "../src/faucet.js";
import { DemoError } from "../src/crowd.js";
import type { AppAttestConfig } from "../src/config.js";
import type { Market } from "../src/markets.js";
import { makeAssertion, makeAttestation, testRoot } from "./attest-fixture.js";

// Pools close at 23:59 UTC; pin the clock to tomorrow's midday so fixtures never straddle
// midnight and the freshly minted test certificates are already valid.
const DAY_MS = 86_400_000;
before(() => mock.timers.enable({ apis: ["Date"], now: Date.now() - (Date.now() % DAY_MS) + DAY_MS + DAY_MS / 2 }));
after(() => mock.timers.reset());

function setup(
  appAttest: AppAttestConfig = { mode: "optional", appId: null, environment: "development" },
  { usdc = false, faucet = null as FaucetLike | null, demo = null as DemoLike | null } = {},
) {
  const db = openDb(":memory:");
  const calls: string[] = [];
  let entry: EntryState | undefined = EntryState.Committed;
  const chain = {
    contractId: "CXLM",
    read: async () => false,
    entry: async () => entry,
    pool: async () => {
      throw new Error("unused");
    },
    invoke: async (_signer: Keypair, method: string) => {
      calls.push(method);
      return { hash: `tx-${calls.length}`, value: undefined };
    },
  };
  // A USDC contract, when asked for, records its calls as "usdc <method> <first argument>".
  const usdcChain = {
    contractId: "CUSDC",
    read: async () => false,
    entry: async () => entry,
    pool: async () => {
      throw new Error("unused");
    },
    invoke: async (_signer: Keypair, method: string, ...args: xdr.ScVal[]) => {
      calls.push(`usdc ${method} ${args[0] ? scValToNative(args[0]) : ""}`);
      return { hash: `tx-${calls.length}`, value: undefined };
    },
  };
  const markets: Market[] = [{ asset: "XLM", chain: chain as never, startLedger: 0 }];
  if (usdc) markets.push({ asset: "USDC", chain: usdcChain as never, startLedger: 0 });
  const app = createApp({ db, markets, verifier: Keypair.random(), webOrigins: [], appAttest, attestRoot: testRoot, faucet, demo });

  const t = now();
  const closesAt = t + 3600;
  db.prepare(
    `insert into pools values (1, '10K Daily', ?, 10000, '500000000', ?, ?, ?, 1000, 3, 0, 0)`,
  ).run(Kind.RunWalk, t - 86_400, closesAt, closesAt + 1800);

  const account = Keypair.random();
  const commitAt = t - 7200;
  const indexCommit = () =>
    db.prepare("insert into entries values (1, ?, 'committed', null, ?, ?)").run(account.publicKey(), commitAt, commitAt);
  indexCommit();

  const device = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const devicePub = device.publicKey.export({ format: "der", type: "spki" }).toString("base64");

  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const signed = (path: string, payload: object, assertion?: (raw: string) => string) => {
    const raw = JSON.stringify({ address: account.publicKey(), ...payload });
    return call("POST", path, {
      payload: raw,
      signature: sign("sha256", Buffer.from(raw), device.privateKey).toString("base64"),
      assertion: assertion?.(raw),
    });
  };
  const sep53 = (msg: string) =>
    Buffer.from(account.sign(createHash("sha256").update(`Stellar Signed Message:\n${msg}`).digest())).toString("base64");

  return { db, calls, call, signed, sep53, account, devicePub, closesAt, indexCommit, setEntry: (e?: EntryState) => (entry = e) };
}

async function link(s: ReturnType<typeof setup>) {
  const timestamp = now();
  const address = s.account.publicKey();
  return s.call("POST", "/devices/link", {
    address,
    publicKey: s.devicePub,
    timestamp,
    signature: s.sep53(`oath:link:${address}:${s.devicePub}:${timestamp}`),
  });
}

test("linking requires the account key and marks the account on-chain", async () => {
  const s = setup();
  const bad = await s.call("POST", "/devices/link", {
    address: s.account.publicKey(),
    publicKey: s.devicePub,
    timestamp: now(),
    signature: Buffer.from(Keypair.random().sign(Buffer.alloc(32))).toString("base64"),
  });
  assert.equal(bad.status, 401);
  assert.equal((await link(s)).status, 200);
  assert.deepEqual(s.calls, ["set_linked"]);
});

test("web pairing hands a session to the browser once", async () => {
  const s = setup();
  await link(s);
  const { id, secret } = (await (await s.call("POST", "/pairings", { address: s.account.publicKey() })).json()) as {
    id: string;
    secret: string;
  };
  const poll = () => s.call("GET", `/pairings/${id}`, undefined, { Authorization: `Bearer ${secret}` });
  assert.deepEqual(await (await poll()).json(), { status: "waiting" });
  assert.equal((await s.signed("/pairings/confirm", { id, secret: "wrong", ts: now() })).status, 404);
  assert.equal((await s.signed("/pairings/confirm", { id, secret, ts: now() })).status, 200);
  assert.equal((await s.signed("/pairings/confirm", { id, secret, ts: now() })).status, 410);

  const { session } = (await (await poll()).json()) as { session: string };
  assert.ok(session);
  assert.equal(((await (await poll()).json()) as { session: unknown }).session, null);

  const live = `/accounts/${s.account.publicKey()}/live`;
  assert.equal((await s.call("GET", live)).status, 401);
  assert.equal((await s.call("GET", live, undefined, { Authorization: `Bearer ${session}` })).status, 200);
});

test("pairing refuses a phone holding a different wallet", async () => {
  const s = setup();
  await link(s);
  const { id, secret } = (await (await s.call("POST", "/pairings", { address: Keypair.random().publicKey() })).json()) as {
    id: string;
    secret: string;
  };
  assert.equal((await s.signed("/pairings/confirm", { id, secret, ts: now() })).status, 409);
});

test("an accepted proof is attested once", async () => {
  const s = setup();
  await link(s);
  const start = now() - 3600;
  const proof = {
    poolId: 1,
    nonce: "n0000000000000001",
    startedAt: start,
    endedAt: start + 3500,
    meters: 10_050,
    steps: 9_500,
    splits: Array.from({ length: 10 }, () => ({ meters: 1005, seconds: 340 })),
    motion: { automotiveSeconds: 0, cyclingSeconds: 0 },
  };
  const first = await s.signed("/proofs", proof);
  assert.deepEqual(await first.json(), { accepted: true, txHash: "tx-2" });
  const again = await s.signed("/proofs", { ...proof, nonce: "n0000000000000002" });
  assert.deepEqual(await again.json(), { accepted: true, txHash: "tx-2" });
  assert.deepEqual(s.calls, ["set_linked", "attest"]);
});

test("proofs need a committed entry, a valid signature and a fresh nonce", async () => {
  const s = setup();
  await link(s);
  const start = now() - 3600;
  const short = {
    poolId: 1,
    nonce: "n0000000000000003",
    startedAt: start,
    endedAt: start + 1800,
    meters: 5_000,
    steps: 5_000,
    splits: [{ meters: 5000, seconds: 1800 }],
    motion: { automotiveSeconds: 0, cyclingSeconds: 0 },
  };
  assert.deepEqual(await (await s.signed("/proofs", short)).json(), { accepted: false, reason: "goal_not_met" });
  assert.equal((await s.signed("/proofs", short)).status, 409);

  const forged = await s.call("POST", "/proofs", {
    payload: JSON.stringify({ address: s.account.publicKey(), ...short }),
    signature: Buffer.alloc(64).toString("base64"),
  });
  assert.equal(forged.status, 401);

  s.setEntry(undefined);
  assert.equal((await s.signed("/proofs", { ...short, nonce: "n0000000000000004" })).status, 409);
});

test("a proof for a finish already attested on-chain is accepted without attesting again", async () => {
  const s = setup();
  await link(s);
  const start = now() - 3600;
  const proof = {
    poolId: 1,
    nonce: "n0000000000000005",
    startedAt: start,
    endedAt: start + 3500,
    meters: 10_050,
    steps: 9_500,
    splits: Array.from({ length: 10 }, () => ({ meters: 1005, seconds: 340 })),
    motion: { automotiveSeconds: 0, cyclingSeconds: 0 },
  };
  // The attest landed, but the phone never got the answer and no accepted proof was recorded.
  for (const [i, state] of [EntryState.Finished, EntryState.Paid].entries()) {
    s.setEntry(state);
    const res = await s.signed("/proofs", { ...proof, nonce: `n000000000000001${i}` });
    assert.deepEqual(await res.json(), { accepted: true });
  }
  assert.deepEqual(s.calls, ["set_linked"]);
});

test("proofs wait until the commit is indexed", async () => {
  const s = setup();
  await link(s);
  s.db.prepare("delete from entries").run();
  const start = now() - 3600;
  const res = await s.signed("/proofs", {
    poolId: 1,
    nonce: "n0000000000000009",
    startedAt: start,
    endedAt: start + 3500,
    meters: 10_050,
    steps: 9_500,
    splits: Array.from({ length: 10 }, () => ({ meters: 1005, seconds: 340 })),
    motion: { automotiveSeconds: 0, cyclingSeconds: 0 },
  });
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: "commit_pending" });
});

test("with App Attest required, phones attest once and assert every request", async () => {
  const appId = "TEAM123456.run.getoath.app";
  const s = setup({ mode: "required", appId, environment: "development" });
  const address = s.account.publicKey();
  const linkBody = (extra: object = {}) => {
    const timestamp = now();
    return {
      address,
      publicKey: s.devicePub,
      timestamp,
      signature: s.sep53(`oath:link:${address}:${s.devicePub}:${timestamp}`),
      ...extra,
    };
  };

  assert.deepEqual(await (await s.call("POST", "/devices/link", linkBody())).json(), { error: "attestation_required" });

  const { challenge } = (await (await s.call("POST", "/devices/challenge")).json()) as { challenge: string };
  const key = makeAttestation(`oath:attest:${address}:${s.devicePub}:${challenge}`, appId);
  const attestation = { keyId: key.keyId, object: key.object, challenge };
  assert.equal((await s.call("POST", "/devices/link", linkBody({ attestation }))).status, 200);
  // A challenge works once.
  assert.deepEqual(await (await s.call("POST", "/devices/link", linkBody({ attestation }))).json(), { error: "bad_challenge" });

  const progress = { poolId: 1, meters: 1000, steps: 1200, ts: now() };
  // The failed relink above left the attested key in place, so requests need an assertion.
  assert.equal((await s.signed("/progress", progress)).status, 401);
  let counter = 0;
  const assert1 = (raw: string) => makeAssertion(key, raw, appId, ++counter);
  assert.equal((await s.signed("/progress", progress, assert1)).status, 200);

  const res = await s.signed("/progress", { ...progress, ts: now() }, (raw) => makeAssertion(key, raw, appId, counter));
  assert.equal(res.status, 401, "a reused counter is rejected");
  assert.equal((await s.signed("/progress", { ...progress, meters: 2000 }, assert1)).status, 200);
});

test("the pool list shows only what the keeper opened from its current templates", async () => {
  const { db, call, closesAt } = setup();
  const insert = db.prepare(`insert into pools values (?, ?, ?, 5000, '100000000', ?, ?, ?, 1000, 0, 0, 0)`);
  insert.run(2, "5K Walk", Kind.Walk, closesAt - 86_400, closesAt, closesAt + 1800);
  insert.run(3, "5K Steps", Kind.Steps, closesAt - 86_400, closesAt, closesAt + 1800);
  db.prepare("insert into schedule values ('2026-12-16', '5k-walk', 2), ('2026-12-16', '5k-steps', 3)").run();

  const { pools } = (await (await call("GET", "/pools")).json()) as { pools: { id: number }[] };
  // Only the current 5k-steps pool: the retired 5k-walk one and the never-scheduled pool 1 stay off.
  assert.deepEqual(
    pools.map((p) => p.id),
    [3],
  );
  // Still reachable by id, for history and payouts.
  assert.equal((await call("GET", "/pools/2")).status, 200);
});

test("a pool lists everyone in it, in the order they joined", async () => {
  const { db, call, closesAt } = setup();
  db.prepare(`insert into pools values (4, '5K Steps', ?, 5000, '100000000', ?, ?, ?, 1000, 3, 1, 1)`).run(
    Kind.Steps,
    closesAt - 3 * 86_400,
    closesAt - 2 * 86_400,
    closesAt - 2 * 86_400 + 1800,
  );
  const add = db.prepare("insert into entries values (4, ?, ?, ?, ?, 0)");
  add.run("GB", "committed", null, 200);
  add.run("GA", "paid", "190000000", 100);
  add.run("GC", "finished", null, 300);

  const { entries } = (await (await call("GET", "/pools/4/entries")).json()) as { entries: { address: string; result: string; paid: string | null }[] };
  assert.deepEqual(
    entries.map((e) => [e.address, e.result, e.paid]),
    [
      ["GA", "kept", "190000000"],
      ["GB", "burned", null],
      ["GC", "kept", null],
    ],
  );
});

test("visitors can put the demo account in a pool", async () => {
  const joined: number[] = [];
  const demo: DemoLike = {
    demo: Keypair.random().publicKey(),
    joinDemo: async (poolId) => {
      if (joined.length > 0) throw new DemoError("one_pool_a_day");
      joined.push(poolId);
      return { hash: "tx" };
    },
  };
  assert.equal((await setup().call("POST", "/demo/join", { poolId: 1 })).status, 404);
  const { call } = setup(undefined, { demo });

  assert.deepEqual(await (await call("GET", "/demo")).json(), { address: demo.demo });
  assert.equal((await call("POST", "/demo/join", { poolId: "1" })).status, 400);
  const res = await call("POST", "/demo/join", { poolId: 1 });
  assert.deepEqual(await res.json(), { hash: "tx" });
  const again = await call("POST", "/demo/join", { poolId: 1 });
  assert.equal(again.status, 409);
  assert.deepEqual(await again.json(), { error: "one_pool_a_day" });
  assert.deepEqual(joined, [1]);
});

test("the faucet gives each account each asset once a day", async () => {
  const given: string[] = [];
  const faucet: FaucetLike = {
    give: async (address, asset) => {
      if (asset === "USDC" && given.length === 0) throw new FaucetError("no_trustline");
      given.push(`${asset} ${address}`);
      return { asset, amount: asset === "XLM" ? "100" : "10", hash: "tx" };
    },
  };
  const { call, account } = setup(undefined, { faucet });
  const address = account.publicKey();

  assert.equal((await call("POST", "/faucet", { address: "nope", asset: "XLM" })).status, 400);
  assert.equal((await call("POST", "/faucet", { address, asset: "BTC" })).status, 400);
  // No USDC trustline: nothing is given and nothing is booked, so it can be tried again.
  const untrusted = await call("POST", "/faucet", { address, asset: "USDC" });
  assert.equal(untrusted.status, 409);
  assert.equal(((await untrusted.json()) as { error: string }).error, "no_trustline");

  assert.equal((await call("POST", "/faucet", { address, asset: "XLM" })).status, 200);
  assert.equal((await call("POST", "/faucet", { address, asset: "XLM" })).status, 429);
  assert.equal((await call("POST", "/faucet", { address, asset: "USDC" })).status, 200);
  assert.deepEqual(given, [`XLM ${address}`, `USDC ${address}`]);

  assert.equal((await setup().call("POST", "/faucet", { address, asset: "XLM" })).status, 404);
});

test("the root names the API instead of a 404", async () => {
  const res = await setup().call("GET", "/");
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as { name: string }).name, "OATH API");
});

test("a USDC pool is served under its own id and attested in the USDC contract", async () => {
  const s = setup(undefined, { usdc: true });
  const t = now();
  const closesAt = t + 3600;
  s.db.prepare(`insert into pools values (1000000005, '5K Steps', ?, 5000, '10000000', ?, ?, ?, 1000, 1, 0, 0)`).run(
    Kind.Steps,
    t - 86_400,
    closesAt,
    closesAt + 1800,
  );
  s.db.prepare("insert into entries values (1000000005, ?, 'committed', null, ?, ?)").run(s.account.publicKey(), t - 7200, t - 7200);

  const linked = await link(s);
  assert.equal(linked.status, 200);
  const address = s.account.publicKey();
  assert.deepEqual(s.calls, ["set_linked", `usdc set_linked ${address}`]);

  const pool = (await (await s.call("GET", "/pools/1000000005")).json()) as Record<string, unknown>;
  assert.deepEqual([pool.asset, pool.contractId, pool.chainId], ["USDC", "CUSDC", 5]);
  const xlmPool = (await (await s.call("GET", "/pools/1")).json()) as Record<string, unknown>;
  assert.deepEqual([xlmPool.asset, xlmPool.contractId, xlmPool.chainId], ["XLM", "CXLM", 1]);

  const proof = {
    poolId: 1000000005,
    nonce: "n0000000000000009",
    startedAt: t - 3600,
    endedAt: t - 100,
    meters: 0,
    steps: 6_000,
    splits: [],
    motion: { automotiveSeconds: 0, cyclingSeconds: 0 },
  };
  assert.deepEqual(await (await s.signed("/proofs", proof)).json(), { accepted: true, txHash: "tx-3" });
  assert.equal(s.calls.at(-1), "usdc attest 5");
});

test("pool ids no contract covers are not found", async () => {
  const s = setup();
  assert.equal((await s.call("GET", "/pools/1000000005")).status, 404);
});

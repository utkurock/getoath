import { serve } from "@hono/node-server";
import { Keypair } from "@stellar/stellar-sdk";
import { createApp } from "./app.js";
import { Chain } from "./chain.js";
import { loadConfig } from "./config.js";
import { Crowd } from "./crowd.js";
import { Faucet } from "./faucet.js";
import { openDb } from "./db.js";
import { catchUp, syncEvents } from "./indexer.js";
import { ensurePools, linkMarket, pruneExpired, settlePools } from "./keeper.js";
import type { Market } from "./markets.js";

const cfg = loadConfig();
const db = openDb(cfg.dbPath);
const admin = Keypair.fromSecret(cfg.adminSecret);
const verifier = Keypair.fromSecret(cfg.verifierSecret);
const chain = (contractId: string) => new Chain(cfg.rpcUrl, cfg.networkPassphrase, contractId, verifier.publicKey());
const markets: Market[] = [{ asset: "XLM", chain: chain(cfg.contractId), startLedger: cfg.startLedger }];
if (cfg.usdc) markets.push({ asset: "USDC", chain: chain(cfg.usdc.contractId), startLedger: cfg.usdc.startLedger });
const crowd = cfg.crowdSeed ? new Crowd(db, markets[0]!, verifier, cfg.crowdSeed) : null;
const faucet = cfg.crowdSeed ? new Faucet(cfg.rpcUrl, cfg.horizonUrl, cfg.networkPassphrase, cfg.crowdSeed) : null;

/** Runs `task` every `ms`, never overlapping with itself. */
function every(name: string, ms: number, task: () => Promise<void>) {
  const tick = async () => {
    try {
      await task();
    } catch (err) {
      console.error(`${name}:`, err instanceof Error ? err.message : err);
    }
    setTimeout(tick, ms).unref();
  };
  void tick();
}

// The keeper starts only once the indexer has caught up with the chain, so every pool an earlier
// run created is known before it books or creates any. A failed pass is retried, never skipped.
async function start() {
  for (;;) {
    try {
      for (const market of markets) await catchUp(db, market);
      break;
    } catch (err) {
      console.error("indexer:", err instanceof Error ? err.message : err);
      await new Promise((r) => setTimeout(r, 5_000));
    }
  }
  every("indexer", 5_000, async () => {
    for (const market of markets) await syncEvents(db, market);
  });
  every("links", 60_000, async () => {
    for (const market of markets) await linkMarket(db, market, verifier);
  });
  every("keeper", 60_000, async () => {
    await ensurePools(db, markets, admin);
    await settlePools(db, markets, verifier);
    pruneExpired(db);
  });
  if (crowd) every("crowd", 60_000, () => crowd.tick());
}
void start();

const server = serve(
  { fetch: createApp({ db, markets, verifier, webOrigins: cfg.webOrigins, appAttest: cfg.appAttest, demo: crowd, faucet }).fetch, port: cfg.port },
  (info) => console.log(`oath api on :${info.port}`),
);

// A redeploy stops the old process with SIGTERM: finish open requests, close the database and exit cleanly.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    console.log(`oath api: ${signal}, shutting down`);
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5_000).unref();
  });
}

import { serve } from "@hono/node-server";
import { Keypair } from "@stellar/stellar-sdk";
import { createApp } from "./app.js";
import { Chain } from "./chain.js";
import { loadConfig } from "./config.js";
import { openDb } from "./db.js";
import { syncEvents } from "./indexer.js";
import { ensurePools, pruneExpired, settlePools } from "./keeper.js";

const cfg = loadConfig();
const db = openDb(cfg.dbPath);
const admin = Keypair.fromSecret(cfg.adminSecret);
const verifier = Keypair.fromSecret(cfg.verifierSecret);
const chain = new Chain(cfg.rpcUrl, cfg.networkPassphrase, cfg.contractId, verifier.publicKey());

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

every("indexer", 5_000, () => syncEvents(db, chain, cfg.startLedger));
every("keeper", 60_000, async () => {
  await ensurePools(db, chain, admin);
  await settlePools(db, chain, verifier);
  pruneExpired(db);
});

serve({ fetch: createApp({ db, chain, verifier, webOrigins: cfg.webOrigins, appAttest: cfg.appAttest }).fetch, port: cfg.port }, (info) =>
  console.log(`oath api on :${info.port}`),
);

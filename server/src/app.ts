import type { Keypair } from "@stellar/stellar-sdk";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { type Chain, ContractError, EntryState, arg } from "./chain.js";
import {
  hashToken,
  isAccount,
  isDeviceKey,
  randomToken,
  sameHash,
  verifyAccountMessage,
  verifyDevice,
} from "./crypto.js";
import { type Db, now } from "./db.js";
import { checkProof, parseProof } from "./proof.js";
import { type PoolRow, getPool, poolJson, refreshPool } from "./pools.js";

export interface AppDeps {
  db: Db;
  chain: Pick<Chain, "invoke" | "read" | "entry" | "pool">;
  verifier: Keypair;
  webOrigins: string[];
}

interface DeviceRow {
  address: string;
  public_key: string;
  linked_at: number;
  last_seen: number | null;
}

const FRESH = 300;
const PAIRING_TTL = 120;
const SESSION_TTL = 30 * 86_400;

const fail = (status: 400 | 401 | 403 | 404 | 409 | 410, code: string): never => {
  throw new HTTPException(status, { message: code });
};

function isFresh(ts: unknown): ts is number {
  return typeof ts === "number" && Math.abs(now() - ts) <= FRESH;
}

async function readJson(c: Context): Promise<Record<string, unknown>> {
  const body = await c.req.json().catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) fail(400, "bad_request");
  return body as Record<string, unknown>;
}

export function createApp({ db, chain, verifier, webOrigins }: AppDeps) {
  const app = new Hono();

  app.use("*", cors({ origin: webOrigins, allowMethods: ["GET", "POST"], allowHeaders: ["Content-Type", "Authorization"] }));
  app.use("*", bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "too_large" }, 413) }));

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    if (err instanceof ContractError) return c.json({ error: "contract", code: err.code }, 409);
    console.error(err);
    return c.json({ error: "internal" }, 500);
  });

  /** A request signed by the phone's device key: `{ payload: "<json>", signature: "<base64 DER>" }`. */
  async function deviceRequest(c: Context) {
    const body = await readJson(c);
    if (typeof body.payload !== "string" || typeof body.signature !== "string") fail(400, "bad_request");
    const raw = body.payload as string;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(raw);
    } catch {
      return fail(400, "bad_request");
    }
    if (typeof payload !== "object" || payload === null || !isAccount(payload.address)) fail(400, "bad_request");
    const device = db.prepare("select * from devices where address = ?").get(payload.address as string) as
      | DeviceRow
      | undefined;
    if (!device) return fail(403, "device_not_linked");
    if (!verifyDevice(device.public_key, raw, body.signature as string)) fail(401, "bad_signature");
    db.prepare("update devices set last_seen = ? where address = ?").run(now(), device.address);
    return { payload, address: device.address };
  }

  function sessionFor(c: Context, address: string) {
    const token = c.req.header("Authorization")?.replace(/^Bearer /, "");
    if (!token) fail(401, "no_session");
    const row = db
      .prepare("select address from sessions where token_hash = ? and expires_at > ?")
      .get(hashToken(token!), now()) as { address: string } | undefined;
    if (!row || row.address !== address) fail(401, "no_session");
  }

  async function poolOrFetch(id: number): Promise<PoolRow> {
    const cached = getPool(db, id);
    if (cached) return cached;
    try {
      return await refreshPool(db, chain as Chain, id);
    } catch (err) {
      if (err instanceof ContractError && err.code === 1) fail(404, "pool_not_found");
      throw err;
    }
  }

  app.get("/health", (c) => c.json({ ok: true }));

  // ---- pools ---------------------------------------------------------------

  app.get("/pools", (c) => {
    const t = now();
    const rows = db
      .prepare("select * from pools where closes_at > ? order by closes_at, id")
      .all(t - 2 * 86_400) as unknown as PoolRow[];
    return c.json({ now: t, pools: rows.map((p) => poolJson(p, t)) });
  });

  app.get("/pools/:id{[0-9]+}", async (c) => c.json(poolJson(await poolOrFetch(Number(c.req.param("id"))))));

  // ---- accounts --------------------------------------------------------------

  app.get("/accounts/:address", (c) => {
    const address = c.req.param("address");
    if (!isAccount(address)) fail(400, "bad_address");
    const t = now();
    const device = db.prepare("select 1 from devices where address = ?").get(address);
    const rows = db
      .prepare(
        `select e.state, e.paid, e.committed_at, p.* from entries e join pools p on p.id = e.pool_id
         where e.address = ? order by p.closes_at desc, p.id desc limit 60`,
      )
      .all(address) as unknown as (PoolRow & { state: string; paid: string | null; committed_at: number | null })[];
    const entries = rows.map((r) => {
      const pool = poolJson(r, t);
      const result =
        r.state === "committed" ? (pool.status === "settled" ? "burned" : "pending") : "kept";
      return { poolId: r.id, state: r.state, paid: r.paid, committedAt: r.committed_at, result, pool };
    });
    return c.json({ address, linked: Boolean(device), entries });
  });

  app.get("/accounts/:address/live", (c) => {
    const address = c.req.param("address");
    if (!isAccount(address)) fail(400, "bad_address");
    sessionFor(c, address);
    const device = db.prepare("select linked_at, last_seen from devices where address = ?").get(address) as
      | { linked_at: number; last_seen: number | null }
      | undefined;
    const progress = db
      .prepare(
        `select pr.pool_id as poolId, pr.meters, pr.steps, pr.updated_at as updatedAt from progress pr
         join pools p on p.id = pr.pool_id where pr.address = ? and p.settles_at > ?`,
      )
      .all(address, now());
    const lastProof = db.prepare("select max(created_at) as at from proofs where address = ?").get(address) as {
      at: number | null;
    };
    return c.json({
      device: device ? { linkedAt: device.linked_at, lastSeen: device.last_seen } : null,
      progress,
      lastProofAt: lastProof.at,
    });
  });

  // ---- device linking ----------------------------------------------------

  /** The phone proves it holds the account key and registers its Secure Enclave key. */
  app.post("/devices/link", async (c) => {
    const { address, publicKey, timestamp, signature } = await readJson(c);
    if (!isAccount(address) || !isDeviceKey(publicKey) || !isFresh(timestamp) || typeof signature !== "string") {
      return fail(400, "bad_request");
    }
    if (!verifyAccountMessage(address, `oath:link:${address}:${publicKey}:${timestamp}`, signature)) {
      fail(401, "bad_signature");
    }
    db.prepare(
      `insert into devices (address, public_key, linked_at) values (?, ?, ?)
       on conflict (address) do update set public_key = excluded.public_key, linked_at = excluded.linked_at`,
    ).run(address, publicKey, now());
    if (!(await chain.read<boolean>("is_linked", arg.address(address)))) {
      await chain.invoke(verifier, "set_linked", arg.address(address), arg.bool(true));
    }
    return c.json({ linked: true });
  });

  app.post("/devices/unlink", async (c) => {
    const { address, timestamp, signature } = await readJson(c);
    if (!isAccount(address) || !isFresh(timestamp) || typeof signature !== "string") return fail(400, "bad_request");
    if (!verifyAccountMessage(address, `oath:unlink:${address}:${timestamp}`, signature)) fail(401, "bad_signature");
    db.prepare("delete from devices where address = ?").run(address);
    db.prepare("delete from sessions where address = ?").run(address);
    await chain.invoke(verifier, "set_linked", arg.address(address), arg.bool(false));
    return c.json({ linked: false });
  });

  // ---- web pairing ---------------------------------------------------------

  app.post("/pairings", async (c) => {
    const { address } = await readJson(c);
    if (!isAccount(address)) return fail(400, "bad_address");
    const id = randomToken(12);
    const secret = randomToken(24);
    const expiresAt = now() + PAIRING_TTL;
    db.prepare("insert into pairings (id, secret_hash, address, expires_at) values (?, ?, ?, ?)").run(
      id,
      hashToken(secret),
      address,
      expiresAt,
    );
    return c.json({ id, secret, expiresAt, uri: `oath://pair?id=${id}&secret=${secret}` });
  });

  app.get("/pairings/:id", (c) => {
    const secret = c.req.header("Authorization")?.replace(/^Bearer /, "") ?? "";
    const row = db.prepare("select * from pairings where id = ?").get(c.req.param("id")) as
      | { secret_hash: string; expires_at: number; session_token: string | null; confirmed_at: number | null }
      | undefined;
    if (!row || !sameHash(row.secret_hash, hashToken(secret))) return fail(404, "not_found");
    if (row.confirmed_at) {
      // Hand the session to the browser once.
      db.prepare("update pairings set session_token = null where id = ?").run(c.req.param("id"));
      return c.json({ status: "linked", session: row.session_token });
    }
    return c.json({ status: row.expires_at < now() ? "expired" : "waiting" });
  });

  app.post("/pairings/confirm", async (c) => {
    const { payload, address } = await deviceRequest(c);
    if (!isFresh(payload.ts) || typeof payload.id !== "string" || typeof payload.secret !== "string") {
      return fail(400, "bad_request");
    }
    const row = db.prepare("select * from pairings where id = ?").get(payload.id) as
      | { secret_hash: string; address: string; expires_at: number; confirmed_at: number | null }
      | undefined;
    if (!row || !sameHash(row.secret_hash, hashToken(payload.secret))) return fail(404, "not_found");
    if (row.confirmed_at || row.expires_at < now()) fail(410, "expired");
    if (row.address !== address) fail(409, "wallet_mismatch");

    const session = randomToken();
    db.prepare("insert into sessions (token_hash, address, expires_at) values (?, ?, ?)").run(
      hashToken(session),
      address,
      now() + SESSION_TTL,
    );
    db.prepare("update pairings set confirmed_at = ?, session_token = ? where id = ?").run(now(), session, payload.id);
    return c.json({ paired: true });
  });

  // ---- activity -----------------------------------------------------------

  app.post("/progress", async (c) => {
    const { payload, address } = await deviceRequest(c);
    const { poolId, meters, steps, ts } = payload;
    if (
      !isFresh(ts) ||
      !Number.isInteger(poolId) ||
      typeof meters !== "number" ||
      !(meters >= 0 && meters < 500_000) ||
      !Number.isInteger(steps) ||
      (steps as number) < 0
    ) {
      return fail(400, "bad_request");
    }
    db.prepare(
      `insert into progress (pool_id, address, meters, steps, updated_at) values (?, ?, ?, ?, ?)
       on conflict (pool_id, address) do update set meters = excluded.meters, steps = excluded.steps,
         updated_at = excluded.updated_at where excluded.updated_at > progress.updated_at`,
    ).run(poolId as number, address, Math.round(meters), steps as number, ts as number);
    return c.json({ ok: true });
  });

  app.post("/proofs", async (c) => {
    const { payload, address } = await deviceRequest(c);
    const proof = parseProof(payload);
    if (!proof) return fail(400, "bad_proof");

    const pool = await poolOrFetch(proof.poolId);
    const accepted = db.prepare("select tx_hash from proofs where pool_id = ? and address = ? and accepted = 1").get(
      proof.poolId,
      address,
    ) as { tx_hash: string } | undefined;
    if (accepted) return c.json({ accepted: true, txHash: accepted.tx_hash });

    const entry = await chain.entry(proof.poolId, address);
    if (entry !== EntryState.Committed) return fail(409, "not_committed");
    const indexed = db
      .prepare("select committed_at from entries where pool_id = ? and address = ?")
      .get(proof.poolId, address) as { committed_at: number | null } | undefined;
    // The commit time comes from the indexed event; the phone retries until it is seen.
    if (!indexed?.committed_at) return fail(409, "commit_pending");

    const verdict = checkProof(
      proof,
      {
        kind: pool.kind,
        goal: pool.goal,
        closesAt: pool.closes_at,
        settlesAt: pool.settles_at,
        committedAt: indexed.committed_at,
      },
      now(),
    );
    const insert = db.prepare(
      `insert into proofs (pool_id, address, nonce, meters, steps, started_at, ended_at, accepted, reason, created_at)
       values (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    );
    let proofId: number;
    try {
      proofId = Number(
        insert.run(
          proof.poolId,
          address,
          proof.nonce,
          Math.round(proof.meters),
          proof.steps,
          proof.startedAt,
          proof.endedAt,
          verdict.ok ? null : verdict.reason,
          now(),
        ).lastInsertRowid,
      );
    } catch {
      return fail(409, "duplicate_nonce");
    }
    if (!verdict.ok) return c.json({ accepted: false, reason: verdict.reason });

    const { hash } = await chain.invoke(verifier, "attest", arg.u32(proof.poolId), arg.address(address));
    db.prepare("update proofs set accepted = 1, tx_hash = ? where id = ?").run(hash, proofId);
    db.prepare(
      `insert into entries (pool_id, address, state, updated_at) values (?, ?, 'finished', ?)
       on conflict (pool_id, address) do update set state = 'finished', updated_at = excluded.updated_at`,
    ).run(proof.poolId, address, now());
    return c.json({ accepted: true, txHash: hash });
  });

  return app;
}

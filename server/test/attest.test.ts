import assert from "node:assert/strict";
import { test } from "node:test";
import { AttestError, verifyAssertion, verifyAttestation } from "../src/appattest.js";
import { makeAssertion, makeAttestation, testRoot } from "./attest-fixture.js";

const appId = "TEAM123456.run.getoath.app";
const settings = { appId, environment: "development" as const, root: testRoot };
const clientData = "oath:attest:GABC:KEY:challenge";

const rejects = (fn: () => unknown, reason: string) =>
  assert.throws(fn, (err) => err instanceof AttestError && err.message === reason);

test("accepts a well-formed attestation and binds the key", () => {
  const a = makeAttestation(clientData, appId);
  const key = verifyAttestation(a.keyId, a.object, Buffer.from(clientData), settings);
  assert.equal(key.keyId, a.keyId);
  assert.ok(key.publicKey.length > 0);
});

test("rejects attestations for other data, apps, environments or roots", () => {
  const a = makeAttestation(clientData, appId);
  rejects(() => verifyAttestation(a.keyId, a.object, Buffer.from("other"), settings), "nonce");
  rejects(() => verifyAttestation(a.keyId, a.object, Buffer.from(clientData), { ...settings, appId: "X.y" }), "app_id");
  rejects(
    () => verifyAttestation(a.keyId, a.object, Buffer.from(clientData), { ...settings, environment: "production" }),
    "environment",
  );
  rejects(() => verifyAttestation(a.keyId, a.object, Buffer.from(clientData), { ...settings, root: undefined }), "chain");
  const other = makeAttestation(clientData, appId);
  rejects(() => verifyAttestation(other.keyId, a.object, Buffer.from(clientData), settings), "key_id");
  rejects(() => verifyAttestation(a.keyId, "bm9wZQ==", Buffer.from(clientData), settings), "cbor");
});

test("assertions must be signed by the key and count upwards", () => {
  const a = makeAttestation(clientData, appId);
  const key = verifyAttestation(a.keyId, a.object, Buffer.from(clientData), settings);
  const payload = '{"poolId":1}';
  assert.equal(verifyAssertion(makeAssertion(a, payload, appId, 1), Buffer.from(payload), { ...key, counter: 0 }, appId), 1);
  rejects(() => verifyAssertion(makeAssertion(a, payload, appId, 1), Buffer.from(payload), { ...key, counter: 1 }, appId), "counter");
  rejects(() => verifyAssertion(makeAssertion(a, payload, appId, 2), Buffer.from("tampered"), { ...key, counter: 1 }, appId), "signature");
  const stranger = makeAttestation(clientData, appId);
  rejects(() => verifyAssertion(makeAssertion(stranger, payload, appId, 5), Buffer.from(payload), { ...key, counter: 0 }, appId), "signature");
});

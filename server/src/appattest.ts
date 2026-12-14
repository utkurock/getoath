import { type KeyObject, X509Certificate, createHash, createPublicKey, verify } from "node:crypto";
import { decode } from "cbor-x";

/** Apple App Attestation Root CA, from https://www.apple.com/certificateauthority/. */
export const APPLE_APP_ATTEST_ROOT = `
-----BEGIN CERTIFICATE-----
MIICITCCAaegAwIBAgIQC/O+DvHN0uD7jG5yH2IXmDAKBggqhkjOPQQDAzBSMSYw
JAYDVQQDDB1BcHBsZSBBcHAgQXR0ZXN0YXRpb24gUm9vdCBDQTETMBEGA1UECgwK
QXBwbGUgSW5jLjETMBEGA1UECAwKQ2FsaWZvcm5pYTAeFw0yMDAzMTgxODMyNTNa
Fw00NTAzMTUwMDAwMDBaMFIxJjAkBgNVBAMMHUFwcGxlIEFwcCBBdHRlc3RhdGlv
biBSb290IENBMRMwEQYDVQQKDApBcHBsZSBJbmMuMRMwEQYDVQQIDApDYWxpZm9y
bmlhMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAERTHhmLW07ATaFQIEVwTtT4dyctdh
NbJhFs/Ii2FdCgAHGbpphY3+d8qjuDngIN3WVhQUBHAoMeQ/cLiP1sOUtgjqK9au
Yen1mMEvRq9Sk3Jm5X8U62H+xTD3FE9TgS41o0IwQDAPBgNVHRMBAf8EBTADAQH/
MB0GA1UdDgQWBBSskRBTM72+aEH/pwyp5frq5eWKoTAOBgNVHQ8BAf8EBAMCAQYw
CgYIKoZIzj0EAwMDaAAwZQIwQgFGnByvsiVbpTKwSga0kP0e8EeDS4+sQmTvb7vn
53O5+FRXgeLhpJ06ysC5PrOyAjEAp5U4xDgEgllF7En3VcE3iexZZtKeYnpqtijV
oyFraWVIyd/dganmrduC1bmTBGwD
-----END CERTIFICATE-----
`;

export type AttestEnvironment = "development" | "production";

export interface AttestSettings {
  /** `<TEAM_ID>.<bundle id>` */
  appId: string;
  environment: AttestEnvironment;
  /** Trust anchor; Apple's root unless a test supplies its own. */
  root?: string;
  now?: Date;
}

export interface AttestedKey {
  keyId: string;
  /** SPKI DER, base64. */
  publicKey: string;
}

export class AttestError extends Error {}

const fail = (reason: string): never => {
  throw new AttestError(reason);
};

const sha256 = (...parts: Uint8Array[]) => createHash("sha256").update(Buffer.concat(parts)).digest();

const AAGUID: Record<AttestEnvironment, Buffer> = {
  development: Buffer.from("appattestdevelop"),
  production: Buffer.concat([Buffer.from("appattest"), Buffer.alloc(7)]),
};

/** DER encoding of OID 1.2.840.113635.100.8.2, the extension that carries the attestation nonce. */
const NONCE_OID = Buffer.from("06092a864886f763640802", "hex");

interface AuthData {
  rpIdHash: Buffer;
  counter: number;
  aaguid?: Buffer;
  credentialId?: Buffer;
}

function parseAuthData(buf: Buffer, withCredential: boolean): AuthData {
  if (buf.length < 37) fail("auth_data");
  const data: AuthData = { rpIdHash: buf.subarray(0, 32), counter: buf.readUInt32BE(33) };
  if (!withCredential) return data;
  if (buf.length < 55) fail("auth_data");
  const length = buf.readUInt16BE(53);
  if (buf.length < 55 + length) fail("auth_data");
  return { ...data, aaguid: buf.subarray(37, 53), credentialId: buf.subarray(55, 55 + length) };
}

/** Reads one DER TLV. */
function tlv(buf: Buffer, offset: number) {
  if (offset + 2 > buf.length) fail("der");
  const tag = buf[offset]!;
  let length = buf[offset + 1]!;
  let pos = offset + 2;
  if (length & 0x80) {
    const bytes = length & 0x7f;
    if (bytes === 0 || bytes > 4) fail("der");
    length = 0;
    for (let i = 0; i < bytes; i++) length = length * 256 + buf[pos++]!;
  }
  if (pos + length > buf.length) fail("der");
  return { tag, content: buf.subarray(pos, pos + length), end: pos + length };
}

/** The 32-byte nonce in the credential certificate: SEQUENCE { [1] OCTET STRING }. */
function certificateNonce(cert: X509Certificate): Buffer {
  const der = cert.raw;
  const at = der.indexOf(NONCE_OID);
  if (at < 0) return fail("nonce_missing");
  let field = tlv(der, at + NONCE_OID.length);
  if (field.tag === 0x01) field = tlv(der, field.end); // "critical" flag
  if (field.tag !== 0x04) fail("nonce_format");
  const seq = tlv(field.content, 0);
  const tagged = seq.tag === 0x30 ? tlv(seq.content, 0) : fail("nonce_format");
  const octets = tagged.tag === 0xa1 ? tlv(tagged.content, 0) : fail("nonce_format");
  if (octets.tag !== 0x04 || octets.content.length !== 32) fail("nonce_format");
  return octets.content;
}

function uncompressedPoint(key: KeyObject): Buffer {
  const jwk = key.export({ format: "jwk" });
  if (jwk.crv !== "P-256" || !jwk.x || !jwk.y) return fail("key_type");
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);
}

function bytes(value: unknown): Buffer {
  return value instanceof Uint8Array ? Buffer.from(value) : fail("cbor");
}

/**
 * Verifies an App Attest attestation object for `keyId`, made over SHA-256 of `clientData`.
 * See "Validating apps that connect to your server" in Apple's DeviceCheck docs.
 */
export function verifyAttestation(keyId: string, attestation: string, clientData: Buffer, s: AttestSettings): AttestedKey {
  let obj: { fmt?: unknown; attStmt?: { x5c?: unknown }; authData?: unknown };
  try {
    obj = decode(Buffer.from(attestation, "base64"));
  } catch {
    return fail("cbor");
  }
  if (obj?.fmt !== "apple-appattest" || !Array.isArray(obj.attStmt?.x5c) || obj.attStmt.x5c.length < 2) fail("format");
  const [leaf, intermediate] = (obj.attStmt!.x5c as unknown[]).slice(0, 2).map((c) => new X509Certificate(bytes(c)));
  const root = new X509Certificate((s.root ?? APPLE_APP_ATTEST_ROOT).trim());
  const now = s.now ?? new Date();
  for (const [cert, issuer] of [
    [leaf!, intermediate!],
    [intermediate!, root],
  ] as const) {
    if (!cert.checkIssued(issuer) || !cert.verify(issuer.publicKey)) fail("chain");
    if (now < new Date(cert.validFrom) || now > new Date(cert.validTo)) fail("chain_expired");
  }

  const authData = bytes(obj.authData);
  if (!certificateNonce(leaf!).equals(sha256(authData, sha256(clientData)))) fail("nonce");

  const id = Buffer.from(keyId, "base64");
  if (!sha256(uncompressedPoint(leaf!.publicKey)).equals(id)) fail("key_id");

  const ad = parseAuthData(authData, true);
  if (!ad.rpIdHash.equals(sha256(Buffer.from(s.appId)))) fail("app_id");
  if (ad.counter !== 0) fail("counter");
  if (!ad.aaguid!.equals(AAGUID[s.environment])) fail("environment");
  if (!ad.credentialId!.equals(id)) fail("credential_id");

  return { keyId, publicKey: leaf!.publicKey.export({ format: "der", type: "spki" }).toString("base64") };
}

/**
 * Verifies an App Attest assertion over SHA-256 of `clientData` and returns its counter,
 * which must be higher than the last one seen for the key.
 */
export function verifyAssertion(
  assertion: string,
  clientData: Buffer,
  key: { publicKey: string; counter: number },
  appId: string,
): number {
  let obj: { signature?: unknown; authenticatorData?: unknown };
  try {
    obj = decode(Buffer.from(assertion, "base64"));
  } catch {
    return fail("cbor");
  }
  const authData = bytes(obj?.authenticatorData);
  const signature = bytes(obj?.signature);
  const ad = parseAuthData(authData, false);
  if (!ad.rpIdHash.equals(sha256(Buffer.from(appId)))) fail("app_id");

  const publicKey = createPublicKey({ key: Buffer.from(key.publicKey, "base64"), format: "der", type: "spki" });
  const nonce = sha256(authData, sha256(clientData));
  if (!verify("sha256", nonce, publicKey, signature)) fail("signature");
  if (ad.counter <= key.counter) fail("counter");
  return ad.counter;
}

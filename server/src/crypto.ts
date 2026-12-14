import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import { Keypair, StrKey } from "@stellar/stellar-sdk";

const SEP53_PREFIX = "Stellar Signed Message:\n";

export function isAccount(address: unknown): address is string {
  return typeof address === "string" && StrKey.isValidEd25519PublicKey(address);
}

/** Verifies a SEP-53 message signature made by a Stellar account key. */
export function verifyAccountMessage(address: string, message: string, signatureB64: string): boolean {
  try {
    const hash = createHash("sha256").update(SEP53_PREFIX + message, "utf8").digest();
    return Keypair.fromPublicKey(address).verify(hash, Buffer.from(signatureB64, "base64"));
  } catch {
    return false;
  }
}

/** Accepts only DER (SPKI) encoded P-256 public keys, as produced by the iPhone's Secure Enclave. */
export function isDeviceKey(publicKeyB64: unknown): publicKeyB64 is string {
  if (typeof publicKeyB64 !== "string" || publicKeyB64.length > 256) return false;
  try {
    const key = createPublicKey({ key: Buffer.from(publicKeyB64, "base64"), format: "der", type: "spki" });
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1";
  } catch {
    return false;
  }
}

/** Verifies an ECDSA P-256 / SHA-256 signature (DER) made by a device key. */
export function verifyDevice(publicKeyB64: string, data: string, signatureB64: string): boolean {
  try {
    const key = createPublicKey({ key: Buffer.from(publicKeyB64, "base64"), format: "der", type: "spki" });
    return verify("sha256", Buffer.from(data, "utf8"), key, Buffer.from(signatureB64, "base64"));
  } catch {
    return false;
  }
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

import { execFileSync } from "node:child_process";
import { type KeyObject, createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode } from "cbor-x";

/** A throwaway CA shaped like Apple's App Attest chain, built with the openssl CLI. */
const dir = mkdtempSync(join(tmpdir(), "oath-attest-"));
const ssl = (...args: string[]) => execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
const sha256 = (...parts: Uint8Array[]) => createHash("sha256").update(Buffer.concat(parts)).digest();

writeFileSync(join(dir, "ca.cnf"), "[v]\nbasicConstraints=critical,CA:true\nkeyUsage=critical,keyCertSign\n");
for (const [name, issuer] of [
  ["root", null],
  ["inter", "root"],
] as const) {
  ssl("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", `${name}.key`);
  ssl("req", "-new", "-key", `${name}.key`, "-subj", `/CN=Test ${name}`, "-out", `${name}.csr`);
  const signer = issuer ? ["-CA", `${issuer}.pem`, "-CAkey", `${issuer}.key`, "-CAcreateserial"] : ["-signkey", `${name}.key`];
  ssl("x509", "-req", "-in", `${name}.csr`, ...signer, "-days", "2", "-extfile", "ca.cnf", "-extensions", "v", "-out", `${name}.pem`);
}

export const testRoot = readFileSync(join(dir, "root.pem"), "utf8");

const AAGUID = { development: Buffer.from("appattestdevelop"), production: Buffer.concat([Buffer.from("appattest"), Buffer.alloc(7)]) };

export interface TestKey {
  keyId: string;
  privateKey: KeyObject;
}

export function makeAttestation(
  clientData: string,
  appId: string,
  environment: keyof typeof AAGUID = "development",
): TestKey & { object: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]);
  const keyId = sha256(point);

  const length = Buffer.alloc(2);
  length.writeUInt16BE(keyId.length);
  const authData = Buffer.concat([
    sha256(Buffer.from(appId)),
    Buffer.from([0x40]),
    Buffer.alloc(4),
    AAGUID[environment],
    length,
    keyId,
    Buffer.from("a50102032620012158", "hex"), // start of a COSE key; not inspected
  ]);
  const nonce = sha256(authData, sha256(Buffer.from(clientData)));

  const n = `leaf-${keyId.toString("hex").slice(0, 8)}`;
  writeFileSync(join(dir, `${n}.key`), privateKey.export({ format: "pem", type: "sec1" }));
  writeFileSync(join(dir, `${n}.cnf`), `[v]\n1.2.840.113635.100.8.2=DER:3024a1220420${nonce.toString("hex")}\n`);
  ssl("req", "-new", "-key", `${n}.key`, "-subj", "/CN=Test leaf", "-out", `${n}.csr`);
  ssl("x509", "-req", "-in", `${n}.csr`, "-CA", "inter.pem", "-CAkey", "inter.key", "-CAcreateserial", "-days", "2", "-extfile", `${n}.cnf`, "-extensions", "v", "-outform", "DER", "-out", `${n}.der`);
  const interDer = ssl("x509", "-in", "inter.pem", "-outform", "DER");

  const object = encode({
    fmt: "apple-appattest",
    attStmt: { x5c: [readFileSync(join(dir, `${n}.der`)), interDer], receipt: Buffer.alloc(0) },
    authData,
  });
  return { keyId: keyId.toString("base64"), privateKey, object: Buffer.from(object).toString("base64") };
}

export function makeAssertion(key: TestKey, clientData: string, appId: string, counter: number): string {
  const count = Buffer.alloc(4);
  count.writeUInt32BE(counter);
  const authenticatorData = Buffer.concat([sha256(Buffer.from(appId)), Buffer.from([0x40]), count]);
  const signature = sign("sha256", sha256(authenticatorData, sha256(Buffer.from(clientData))), key.privateKey);
  return Buffer.from(encode({ signature, authenticatorData })).toString("base64");
}

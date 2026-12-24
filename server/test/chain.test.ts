import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { Chain } from "../src/chain.js";

test("calls from one signer run one at a time, whichever contract they go to", async () => {
  let active = 0;
  let overlapped = false;
  const order: string[] = [];
  // Stands in for building, sending and waiting on a transaction.
  const submit = async (_signer: Keypair, method: string) => {
    if (++active > 1) overlapped = true;
    await new Promise((r) => setTimeout(r, 10));
    active--;
    order.push(method);
    return { hash: method, value: undefined };
  };
  mock.method(Chain.prototype as unknown as { submit: typeof submit }, "submit", submit);
  const signer = Keypair.random();
  const chain = (byte: number) =>
    new Chain("http://localhost:1", "Test", StrKey.encodeContract(Buffer.alloc(32, byte)), signer.publicKey());
  const xlm = chain(1);
  const usdc = chain(2);

  await Promise.all([xlm.invoke(signer, "claim"), usdc.invoke(signer, "attest"), xlm.invoke(signer, "sweep")]);
  assert.equal(overlapped, false);
  assert.deepEqual(order, ["claim", "attest", "sweep"]);

  // Another signer has a line of its own.
  const other = Keypair.random();
  await Promise.all([xlm.invoke(signer, "claim"), usdc.invoke(other, "attest")]);
  assert.equal(overlapped, true);
});

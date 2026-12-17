import { Address, Asset, BASE_FEE, Contract, Operation, TransactionBuilder, nativeToScVal, rpc, type Transaction } from "@stellar/stellar-sdk";
import type { Pool } from "./api";
import { config } from "./config";
import { walletError, walletKit } from "./walletKit";

const server = new rpc.Server(config.rpcUrl);
const USDC = new Asset(config.usdc.code, config.usdc.issuer);

/** Why a commit failed. 10 and 13 come from the token contract moving the stake. */
function friendly(message: string, pool: Pool): string {
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(message)?.[1]);
  if (code === 4) return "Link your iPhone before entering a pool.";
  if (code === 5) return "This pool is not open for commits.";
  if (code === 6) return "You are already in this pool.";
  if (code === 12) return "You are already in a pool today. One pool a day.";
  if (code === 13 || /trustline/i.test(message)) return `Add ${pool.asset} to your wallet first.`;
  if (code === 10 || /balance|underfunded|insufficient/i.test(message)) return `Not enough ${pool.asset} for this stake.`;
  return "The transaction failed. Try again.";
}

export interface WalletOption {
  id: string;
  name: string;
  icon: string;
  /** Installed in this browser, or reachable from here. */
  available: boolean;
  /** Where to get it when it isn't. */
  url: string;
}

/** The most used Stellar wallets, most used first; the rest follow in the kit's order. */
const POPULAR = ["varial", "metamask", "xbull", "lobstr", "albedo", "hana", "rabet"];
const rank = (id: string) => {
  const i = POPULAR.indexOf(id);
  return i === -1 ? POPULAR.length : i;
};

/** The Stellar wallets on offer: those this browser can use first, then by popularity. */
export async function listWallets(): Promise<WalletOption[]> {
  const kit = await walletKit();
  const wallets = await kit.refreshSupportedWallets();
  return wallets
    .map((w) => ({ id: w.id, name: w.name, icon: w.icon, available: w.isAvailable, url: w.url }))
    .sort((a, b) => Number(b.available) - Number(a.available) || rank(a.id) - rank(b.id));
}

/** Asks the chosen wallet for its account. Any Stellar wallet the kit supports will do, on testnet. */
export async function connectWallet(walletId: string): Promise<string> {
  const kit = await walletKit();
  kit.setWallet(walletId);
  let address: string;
  try {
    ({ address } = await kit.fetchAddress());
  } catch (err) {
    throw walletError(err, "The wallet did not share an account.");
  }
  // Not every wallet reports its network; when it does, it has to be testnet.
  const network = await kit.getNetwork().catch(() => null);
  if (network?.networkPassphrase && network.networkPassphrase !== config.networkPassphrase) {
    await kit.disconnect().catch(() => undefined);
    throw new Error("Switch your wallet to Testnet, then connect again.");
  }
  return address;
}

/** Forgets the wallet the kit remembered. */
export async function disconnectWallet(): Promise<void> {
  const kit = await walletKit();
  await kit.disconnect().catch(() => undefined);
}

/** Commits the connected account to a pool, in the pool's own contract. The stake leaves the wallet in this transaction. */
export async function commitToPool(address: string, pool: Pool): Promise<string> {
  const account = await server.getAccount(address);
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(
      new Contract(pool.contractId).call("commit", new Address(address).toScVal(), nativeToScVal(pool.chainId, { type: "u32" })),
    )
    .setTimeout(120)
    .build();

  let prepared;
  try {
    prepared = await server.prepareTransaction(tx);
  } catch (err) {
    throw new Error(friendly(String(err instanceof Error ? err.message : err), pool));
  }
  return signAndSend(address, prepared);
}

/** Adds a USDC trustline, so the account can hold USDC and enter USDC pools. */
export async function addUsdc(address: string): Promise<string> {
  const account = await server.getAccount(address);
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(Operation.changeTrust({ asset: USDC }))
    .setTimeout(120)
    .build();
  return signAndSend(address, tx);
}

async function signAndSend(address: string, tx: Transaction): Promise<string> {
  const kit = await walletKit();
  let signedTxXdr: string;
  try {
    ({ signedTxXdr } = await kit.signTransaction(tx.toXDR(), { networkPassphrase: config.networkPassphrase, address }));
  } catch (err) {
    throw walletError(err, "Signing was declined.");
  }

  const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signedTxXdr, config.networkPassphrase));
  if (sent.status !== "PENDING") throw new Error("The transaction failed. Try again.");
  const res = await server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error("The transaction failed. Try again.");
  return sent.hash;
}

export interface Balances {
  /** In stroops. */
  XLM: string;
  /** In seven-decimal units, or null without a USDC trustline. */
  USDC: string | null;
}

/** The account's XLM and USDC, or null when the account does not exist yet. */
export async function balances(address: string): Promise<Balances | null> {
  const res = await fetch(`${config.horizonUrl}/accounts/${address}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Could not load balance.");
  const body = (await res.json()) as { balances: HorizonBalance[] };
  const usdc = body.balances.find(isUsdc);
  return {
    XLM: toStroops(body.balances.find((b) => b.asset_type === "native")?.balance ?? "0").toString(),
    USDC: usdc ? toStroops(usdc.balance).toString() : null,
  };
}

interface HorizonBalance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
}
const isUsdc = (b: { asset_code?: string; asset_issuer?: string }) =>
  b.asset_code === config.usdc.code && b.asset_issuer === config.usdc.issuer;

/** Horizon's seven-decimal amounts ("12.5000000") in stroops. */
function toStroops(amount: string): bigint {
  const [whole = "0", frac = ""] = amount.split(".");
  return BigInt(whole) * 10_000_000n + BigInt(frac.padEnd(7, "0").slice(0, 7));
}

export interface Transfer {
  id: string;
  kind: "funded" | "received" | "sent";
  /** Unix seconds. */
  date: number;
  /** Signed change in stroops. */
  amount: bigint;
  asset: Pool["asset"];
}

/** Plain XLM and USDC movements on the account (funding and payments), newest first. */
export async function transfers(address: string): Promise<Transfer[]> {
  const res = await fetch(`${config.horizonUrl}/accounts/${address}/operations?order=desc&limit=30`);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error("Could not load activity.");
  const body = (await res.json()) as {
    _embedded: {
      records: {
        id: string;
        type: string;
        created_at: string;
        amount?: string;
        starting_balance?: string;
        to?: string;
        asset_type?: string;
        asset_code?: string;
        asset_issuer?: string;
      }[];
    };
  };
  return body._embedded.records.flatMap((r): Transfer[] => {
    const date = Math.floor(Date.parse(r.created_at) / 1000);
    if (r.type === "create_account") {
      return [{ id: r.id, kind: "funded", date, amount: toStroops(r.starting_balance ?? "0"), asset: "XLM" }];
    }
    const asset = r.asset_type === "native" ? "XLM" : isUsdc(r) ? "USDC" : null;
    if (r.type === "payment" && asset) {
      const amount = toStroops(r.amount ?? "0");
      return r.to === address
        ? [{ id: r.id, kind: "received", date, amount, asset }]
        : [{ id: r.id, kind: "sent", date, amount: -amount, asset }];
    }
    return [];
  });
}

export async function fundWithFriendbot(address: string): Promise<void> {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`);
  if (!res.ok && res.status !== 400) throw new Error("Friendbot is unavailable. Try again later.");
}

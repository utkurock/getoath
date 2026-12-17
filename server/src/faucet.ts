import { createHash } from "node:crypto";
import { Asset, BASE_FEE, Keypair, Operation, TransactionBuilder, rpc, type xdr } from "@stellar/stellar-sdk";

/**
 * Testnet XLM and USDC for anyone trying OATH. A new account gets friendbot's 10,000 XLM; an
 * existing one gets 100 XLM from the faucet account. USDC is bought for the person on the
 * testnet DEX with the faucet's XLM, so it needs their USDC trustline. The faucet refills
 * itself from friendbot: a fresh friendbot account is merged into it when it runs low.
 */
export type FaucetAsset = "XLM" | "USDC";

export class FaucetError extends Error {
  constructor(readonly code: "no_trustline" | "no_liquidity") {
    super(code);
  }
}

export interface Gift {
  asset: FaucetAsset;
  /** In whole units, as Stellar writes them. */
  amount: string;
  hash: string | null;
}

export interface FaucetLike {
  give(address: string, asset: FaucetAsset): Promise<Gift>;
}

const XLM_GIFT = "100";
const USDC_GIFT = "10";
/** The most XLM a USDC gift may cost on the DEX. */
const USDC_MAX_COST = "1000";
const REFILL_BELOW = 2_000;
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const USDC = new Asset("USDC", USDC_ISSUER);

interface HorizonAccount {
  balances: { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }[];
}

export class Faucet implements FaucetLike {
  readonly key: Keypair;
  private readonly server: rpc.Server;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    rpcUrl: string,
    private readonly horizonUrl: string,
    private readonly passphrase: string,
    seed: string,
  ) {
    this.key = Keypair.fromRawEd25519Seed(createHash("sha256").update(`oath-faucet:${seed}`).digest());
    this.server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http://") });
  }

  /** One gift at a time: they all spend from the same account and its sequence number. */
  give(address: string, asset: FaucetAsset): Promise<Gift> {
    const run = this.queue.catch(() => undefined).then(() => this.send(address, asset));
    this.queue = run;
    return run;
  }

  private async send(address: string, asset: FaucetAsset): Promise<Gift> {
    const account = await this.account(address);
    if (asset === "XLM") {
      if (!account) {
        await friendbot(address);
        return { asset, amount: "10000", hash: null };
      }
      await this.refill();
      const hash = await this.submit([Operation.payment({ destination: address, asset: Asset.native(), amount: XLM_GIFT })]);
      return { asset, amount: XLM_GIFT, hash };
    }

    const trusts = account?.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER);
    if (!trusts) throw new FaucetError("no_trustline");
    await this.refill();
    const path = await this.usdcPath();
    const hash = await this.submit([
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: USDC_MAX_COST,
        destination: address,
        destAsset: USDC,
        destAmount: USDC_GIFT,
        path,
      }),
    ]);
    return { asset, amount: USDC_GIFT, hash };
  }

  /** The DEX's cheapest way from XLM to the USDC gift, within what the faucet will pay. */
  private async usdcPath(): Promise<Asset[]> {
    const query = new URLSearchParams({
      source_assets: "native",
      destination_asset_type: "credit_alphanum4",
      destination_asset_code: USDC.code,
      destination_asset_issuer: USDC_ISSUER,
      destination_amount: USDC_GIFT,
    });
    const res = await fetch(`${this.horizonUrl}/paths/strict-receive?${query}`);
    if (!res.ok) throw new Error(`horizon ${res.status}`);
    const body = (await res.json()) as {
      _embedded: { records: { source_amount: string; path: { asset_type: string; asset_code?: string; asset_issuer?: string }[] }[] };
    };
    const best = body._embedded.records
      .filter((r) => Number(r.source_amount) <= Number(USDC_MAX_COST))
      .sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
    if (!best) throw new FaucetError("no_liquidity");
    return best.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code!, p.asset_issuer!)));
  }

  /** Tops the faucet up from friendbot when it runs low, by merging a fresh friendbot account into it. */
  private async refill() {
    const own = await this.account(this.key.publicKey());
    if (!own) return friendbot(this.key.publicKey());
    const xlm = Number(own.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
    if (xlm >= REFILL_BELOW) return;
    const donor = Keypair.random();
    await friendbot(donor.publicKey());
    await this.submit([Operation.accountMerge({ destination: this.key.publicKey(), source: donor.publicKey() })], [donor]);
  }

  private async account(address: string): Promise<HorizonAccount | null> {
    const res = await fetch(`${this.horizonUrl}/accounts/${address}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`horizon ${res.status}`);
    return (await res.json()) as HorizonAccount;
  }

  private async submit(ops: xdr.Operation[], cosigners: Keypair[] = []): Promise<string> {
    const source = await this.server.getAccount(this.key.publicKey());
    const builder = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: this.passphrase }).setTimeout(60);
    for (const op of ops) builder.addOperation(op);
    const tx = builder.build();
    tx.sign(this.key, ...cosigners);
    const sent = await this.server.sendTransaction(tx);
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
      throw new Error(`faucet: send ${sent.status} ${sent.errorResult?.toXDR("base64") ?? ""}`);
    }
    const res = await this.server.pollTransaction(sent.hash, { attempts: 30, sleepStrategy: () => 1000 });
    if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new Error(`faucet: ${res.status} ${sent.hash}`);
    }
    return sent.hash;
  }
}

async function friendbot(address: string) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`);
  // 400: the account exists already.
  if (!res.ok && res.status !== 400) throw new Error(`friendbot ${res.status}`);
}

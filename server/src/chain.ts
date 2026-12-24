import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

/** Events read per request to the RPC. */
export const EVENT_PAGE = 200;

export enum Kind {
  Run = 0,
  Walk = 1,
  RunWalk = 2,
  Steps = 3,
}

export enum EntryState {
  Committed = 0,
  Finished = 1,
  Paid = 2,
}

export interface ChainPool {
  name: string;
  kind: Kind;
  goal: number;
  stake: bigint;
  opens_at: bigint;
  closes_at: bigint;
  settles_at: bigint;
  fee_bps: number;
  committed: number;
  finished: number;
  swept: boolean;
}

export interface ChainEvent {
  name: string;
  topics: unknown[];
  data: Record<string, unknown>;
  ledger: number;
  closedAt: number;
  txHash: string;
}

export class ContractError extends Error {
  constructor(
    readonly code: number | null,
    message: string,
  ) {
    super(message);
  }
}

export const arg = {
  u32: (n: number) => nativeToScVal(n, { type: "u32" }),
  u64: (n: number | bigint) => nativeToScVal(BigInt(n), { type: "u64" }),
  i128: (n: bigint) => nativeToScVal(n, { type: "i128" }),
  bool: (b: boolean) => nativeToScVal(b),
  str: (s: string) => nativeToScVal(s, { type: "string" }),
  address: (a: string) => new Address(a).toScVal(),
};

function toContractError(message: string): ContractError {
  const match = /Error\(Contract, #(\d+)\)/.exec(message);
  return new ContractError(match ? Number(match[1]) : null, message.split("\n")[0] ?? message);
}

/**
 * The last call of each signer. Shared by every contract: an account has one line of sequence
 * numbers, whichever contract it calls.
 */
const queues = new Map<string, Promise<unknown>>();

export class Chain {
  readonly server: rpc.Server;
  private readonly contract: Contract;

  constructor(
    rpcUrl: string,
    private readonly passphrase: string,
    readonly contractId: string,
    private readonly readSource: string,
  ) {
    this.server = new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http://") });
    this.contract = new Contract(contractId);
  }

  async read<T>(method: string, ...args: xdr.ScVal[]): Promise<T> {
    const tx = this.build(new Account(this.readSource, "0"), method, args);
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw toContractError(sim.error);
    return scValToNative(sim.result!.retval) as T;
  }

  /** Submits a contract call. Calls from the same signer run one at a time to keep sequence numbers in order. */
  invoke(signer: Keypair, method: string, ...args: xdr.ScVal[]): Promise<{ hash: string; value: unknown }> {
    const key = signer.publicKey();
    const run = (queues.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => this.submit(signer, method, args));
    queues.set(key, run);
    return run;
  }

  pool(id: number): Promise<ChainPool> {
    return this.read<ChainPool>("pool", arg.u32(id));
  }

  entry(poolId: number, address: string): Promise<EntryState | undefined> {
    return this.read<EntryState | undefined>("entry", arg.u32(poolId), arg.address(address));
  }

  async events(from: { cursor: string } | { startLedger: number }): Promise<{ cursor: string; events: ChainEvent[] }> {
    const filters = [{ type: "contract" as const, contractIds: [this.contractId] }];
    const res = await this.server.getEvents({ ...from, filters, limit: EVENT_PAGE } as rpc.Api.GetEventsRequest);
    return {
      cursor: res.cursor,
      events: res.events.map((e) => ({
        name: String(scValToNative(e.topic[0]!)),
        topics: e.topic.slice(1).map((t) => scValToNative(t)),
        data: (scValToNative(e.value) ?? {}) as Record<string, unknown>,
        ledger: e.ledger,
        closedAt: Math.floor(Date.parse(e.ledgerClosedAt) / 1000),
        txHash: e.txHash,
      })),
    };
  }

  private build(source: Account, method: string, args: xdr.ScVal[]) {
    return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: this.passphrase })
      .addOperation(this.contract.call(method, ...args))
      .setTimeout(60)
      .build();
  }

  private async submit(signer: Keypair, method: string, args: xdr.ScVal[]) {
    const account = await this.server.getAccount(signer.publicKey());
    const raw = this.build(account, method, args);
    const sim = await this.server.simulateTransaction(raw);
    if (rpc.Api.isSimulationError(sim)) throw toContractError(sim.error);
    const tx = rpc.assembleTransaction(raw, sim).build();
    tx.sign(signer);

    // A busy RPC answers TRY_AGAIN_LATER without taking the transaction, so the same signed one can go again.
    let sent = await this.server.sendTransaction(tx);
    for (let wait = 1000; sent.status === "TRY_AGAIN_LATER" && wait <= 16_000; wait *= 2) {
      await new Promise((r) => setTimeout(r, wait));
      sent = await this.server.sendTransaction(tx);
    }
    if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
      throw new Error(`${method}: send ${sent.status}`);
    }
    // Poll past the transaction's 60-second time bound, so NOT_FOUND means it can no longer land.
    const res = await this.server.pollTransaction(sent.hash, { attempts: 70, sleepStrategy: () => 1000 });
    if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new Error(`${method}: ${res.status} ${sent.hash}`);
    }
    return { hash: sent.hash, value: res.returnValue ? scValToNative(res.returnValue) : undefined };
  }
}

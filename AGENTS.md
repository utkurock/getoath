# AGENTS.md

Notes for coding agents working in this repository. Read [README.md](README.md) first for what OATH is.

## Layout

| Path                       | What                                                                       |
| -------------------------- | -------------------------------------------------------------------------- |
| `contracts/pool/src/lib.rs` | Soroban pool contract: create, link, commit, attest, claim, sweep         |
| `server/src/app.ts`        | HTTP API (Hono): device linking, web pairing, progress, proofs            |
| `server/src/proof.ts`      | Pure checks on a phone's step summary (`checkProof`)                       |
| `server/src/appattest.ts`  | Apple App Attest attestation and assertion verification                    |
| `server/src/markets.ts`    | One market per asset (XLM, USDC): its contract and its range of pool ids   |
| `server/src/keeper.ts`     | Opens the daily pools in each market, settles closed ones                  |
| `server/src/crowd.ts`      | Testnet crowd: 80 house wallets that join and finish XLM pools             |
| `server/src/faucet.ts`     | Testnet faucet: XLM, and USDC bought on the DEX, once a day per account    |
| `server/src/indexer.ts`    | Follows contract events into SQLite                                        |
| `server/scripts/`          | `deploy.ts`, `upgrade.ts` (live contracts), `demo.ts` (cycle without a phone) |
| `web/src/`                 | Landing page and web app, with a read-only demo account (Vite, React, MapLibre) |
| `ios/Oath/`                | SwiftUI app: Apple Health steps, Secure Enclave key, signed proofs         |

## Commands

```bash
cargo test --manifest-path contracts/Cargo.toml          # contract tests
stellar contract build --manifest-path contracts/Cargo.toml
cd server && npm test && npm run typecheck               # API tests and types
cd server && npm run demo                                # commit → proof → payout on testnet
cd web && npm run build                                  # types and bundle
```

Run the tests for every part you change. The iPhone app needs Xcode and a device with Apple Health;
`server/scripts/demo.ts` shows how a phone talks to the API when you cannot run it.

## Invariants

- Pools are daily and UTC: they open at 00:00 and close at 23:59 UTC. The keeper's `TEMPLATES` are the lineup.
- One pool a day per account. The contract enforces it per contract (`OnePoolADay`, error 12); the web and
  iPhone apps enforce it across XLM and USDC.
- XLM and USDC pools live in two deployments of the same contract. API pool ids are the contract's id for XLM
  and 1,000,000,000 + the contract's id for USDC (`server/src/markets.ts`). Tables, routes and phones use API ids;
  only contract calls use `chainId`. Clients commit to `pool.contractId` with `pool.chainId`.
- Money only moves in the contract. The API's verifier key may link phones and attest finishes; it can never
  send stakes anywhere but to a finisher (`claim`) or the treasury (`sweep`).
- Payout math lives in `split_of` in the contract; `shareOf` in `server/src/pools.ts` mirrors it and must stay equal.
- 10% of missed stakes is the protocol fee. When nobody finishes, every stake goes to the treasury.
- Phones sign each request with a P-256 device key; the account key signs the link (SEP-53).
  `APP_ATTEST=required` in production, `optional` only for simulators, local work and the demo.
- Changing a `#[contracttype]` struct breaks reading what is already stored on the live contract.
  Plan a migration or a new deployment before you do. New `DataKey` variants are safe; ship them with `npm run upgrade`.
- The demo account's walks and steps are simulated and must stay labelled as such; real routes never leave the phone.

## Conventions

- Small commits, one change each, with a plain-English subject in the imperative.
- No co-author trailers in commit messages.
- Never describe security weaknesses in public places (issues, commits, README). Report them privately.
- Never commit `.env` files, secrets or the licensed Jeko fonts.

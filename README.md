<p align="center">
  <img src="docs/images/landing.png" alt="OATH.RUN landing page: Run it or burn it, next to the iPhone app's Today screen" width="100%">
</p>

<h1 align="center">OATH</h1>

<p align="center">
  <b>Run it or burn it.</b> Daily step pools on Stellar.<br>
  <a href="https://getoath.run">getoath.run</a> · Stellar <b>testnet</b>
</p>

Stake XLM or USDC on today's steps and move before 23:59 UTC. Everyone who reaches the goal gets their
stake back plus an even split of the stakes of everyone who didn't.

## How it works

<p align="center">
  <img src="docs/images/steps.png" alt="Three steps: commit, move, settle" width="100%">
</p>

1. **Commit.** Pick one of today's pools: one a day. Committing locks its stake in the pool contract until the day ends.
2. **Move.** Walk or run before 23:59 UTC. The iPhone app reads the steps from Apple Health and submits a
   signed summary; the API checks it and attests the finish on-chain.
3. **Settle.** Once the proof window closes, finishers are paid their stake plus
   `(missed stakes − 10% protocol fee) ÷ finishers`. If nobody finishes, the stakes go to the treasury.

### Today's pools

A keeper opens four pools in each currency every day at 00:00 UTC. Each closes at 23:59 UTC.
An account can be in one pool a day: the contract refuses a second commit for the same UTC day, and the apps
hold the line between the XLM and USDC contracts.

| Pool      | Goal         | Stake in XLM | Stake in USDC |
| --------- | ------------ | ------------ | ------------- |
| 5K Steps  | 5,000 steps  | 10 XLM       | 1 USDC        |
| 10K Steps | 10,000 steps | 20 XLM       | 2 USDC        |
| 15K Steps | 15,000 steps | 30 XLM       | 3 USDC        |
| 20K Steps | 20,000 steps | 50 XLM       | 5 USDC        |

### XLM and USDC

A stake in XLM is worth more or less by settlement than when it was locked. USDC pools take the price out of it:
a 2 USDC stake comes back as 2 USDC plus the share. They run on a second deployment of the same pool contract,
staking [Circle's USDC](https://developers.circle.com/stablecoins/usdc-contract-addresses) through its Stellar Asset Contract,
with the same admin, verifier and payout rules. One phone link covers both contracts.

To enter a USDC pool a wallet needs a USDC trustline (the web app's and the iPhone app's Wallet page add it in one tap)
and some testnet USDC from [Circle's faucet](https://faucet.circle.com). The API gives USDC pools ids from 1,000,000,000
up, so pool ids never collide between the contracts; each pool also carries its `asset`, `contractId` and `chainId`
(its id in that contract), which is what the apps commit to.

### The split

<p align="center">
  <img src="docs/images/split.png" alt="Example pool: 31 of 128 miss, 1,550 XLM of missed stakes, 14.38 XLM extra per finisher" width="100%">
</p>

In this example 128 people commit 50 XLM each and 97 finish. The 31 missed stakes make 1,550 XLM;
after the 10% fee, 1,395 XLM is shared between the 97 finishers, 14.38 XLM each on top of their own 50.

## Web app

The web app browses pools, commits and follows today from a bigger screen. It connects any Stellar wallet
through [Stellar Wallets Kit](https://stellarwalletskit.dev) (Varial, xBull, Lobstr, Albedo, Hana and more).
Only a linked phone can record steps, so a wallet can commit once its iPhone is linked.

<p align="center">
  <img src="docs/images/app-connect.png" alt="Connect page: No wallet. No oath." width="49%">
  <img src="docs/images/app-pools.png" alt="Today's pools in the web app" width="49%">
</p>

On a phone the site and the web app have their own layout, with the app's places in a tab bar.

<p align="center">
  <img src="docs/images/mobile-landing.png" alt="Landing page on a phone" width="30%">
  &nbsp;
  <img src="docs/images/mobile-pools.png" alt="Today's pools on a phone" width="30%">
  &nbsp;
  <img src="docs/images/mobile-pool.png" alt="A pool on a phone" width="30%">
</p>

## Try it without an iPhone

One command plays a whole pool on testnet, commit → proof → payout, in about four minutes. It needs Node 22.13+ and
nothing else: no keys, no Rust build, no phone.

```bash
cd server && npm install && npm run demo
```

It funds fresh testnet accounts, deploys its own pool contract (30-second proof window) and opens a two-minute pool of
60 steps for 10 XLM. Two people link a simulated phone and commit. Their phones send signed step summaries to the real
API, run in process with `APP_ATTEST=optional` as for the simulator: Ada's 60 steps are attested on-chain, Bo's
20,000 steps in half a minute are turned down by the cadence check. When the pool settles, the keeper pays Ada
19 XLM (the 10 Ada staked plus Bo's, less the 10% fee) and sweeps 1 XLM to the treasury. Every step prints its transaction.

## Demo account and the testnet crowd

On the web app's connect page, **Try the demo account** (or [getoath.run/app/demo](https://getoath.run/app/demo)) opens
the whole app without a wallet or an iPhone, signed in as a testnet account that is already playing: today's oath with
its progress, the pools, the payouts, the wallet's activity, and each day's walk with a map, pace and splits the way
a running app shows it. It lasts until the app is closed.

Visitors can also commit the demo account to an open XLM pool from the pool's page (`POST /demo/join`). Its key stays
on the API, which signs the commit; it replaces the account's own plan for that day, and the verifier attests its
finish an hour later. It is one account for everyone, so it still joins only one pool a day: once someone has put it
in a pool, the others see it there.

The crowd went live on testnet on 17 December 2026, and a contract cannot open pools in the past, so the demo
account's two weeks before that are simulated in the web app (`web/src/lib/demo.ts`): fourteen daily pools, each
paid out by the contract's own split, with the wins and burns counted into the balance it shows. The app says so
on every page of the demo.

The demo account is one of 80 testnet house wallets the API runs (`server/src/crowd.ts`) so the pools are never empty.
Each joins one XLM pool a day at a random hour, smaller goals more often. On each day between 70% and 95% of them
finish; the verifier attests those finishes without a phone, which only these wallets get. Their pools, stakes
and payouts are real testnet transactions. Their walks, maps and step counts are simulated, because a real user's
route never leaves their phone: they come from a set of OpenStreetMap walking loops around Istanbul. The crowd and the
demo account run when `CROWD_SEED` is set; their keys are derived from it, so none is stored.

## Testnet faucet

The web app's faucet ([getoath.run/faucet](https://getoath.run/faucet), at the bottom of its sidebar) and its Wallet page give any Stellar testnet account
100 XLM (10,000 from friendbot for a new account) and 10 USDC, once a day each (`server/src/faucet.ts`). The USDC is
bought for the account on the testnet DEX with the faucet's XLM, so the account needs a USDC trustline first; the
faucet tops itself up from friendbot. It runs when `CROWD_SEED` is set, with a key derived from it.

## On testnet

| Pools | Contract |
| ----- | -------- |
| XLM   | [`CAYVFWUYRVWTOQNZYRVNU3AGAECD67CUUMKSLY6MZAIYJ2II5R6L25OC`](https://stellar.expert/explorer/testnet/contract/CAYVFWUYRVWTOQNZYRVNU3AGAECD67CUUMKSLY6MZAIYJ2II5R6L25OC) |
| USDC  | [`CAX2XBQGEZBCOA3Y7T3QA2MP54UTVZBVQWPHTI4ZQPFXOD2WXYD4VVKH`](https://stellar.expert/explorer/testnet/contract/CAX2XBQGEZBCOA3Y7T3QA2MP54UTVZBVQWPHTI4ZQPFXOD2WXYD4VVKH) |

Transactions on the XLM contract:

| Step                         | Transaction |
| ---------------------------- | ----------- |
| Keeper opens a daily pool    | [`5063ae44…`](https://stellar.expert/explorer/testnet/tx/5063ae4459436b442c3d05e3ab05142d0d8959b15e3087d78553643d1e634d82) |
| API links a phone            | [`936feb8b…`](https://stellar.expert/explorer/testnet/tx/936feb8bb6a6313f95246121d3a61c23f7cef5a981839c131994c8f72d2409bd) |
| A wallet commits its stake   | [`b0bfc315…`](https://stellar.expert/explorer/testnet/tx/b0bfc315af5a4d897c56be192fc6af2136486749d9d92bf574e0c61715521047) |
| Keeper sweeps a settled pool | [`16822f93…`](https://stellar.expert/explorer/testnet/tx/16822f933f2f8fec05bae3cb2b47af25a2d0e9a4b7f53fd454d982a31951eca4) |

A run of `npm run demo` on its own contract
[`CCHPHAHC…`](https://stellar.expert/explorer/testnet/contract/CCHPHAHC6G5DA6TCMZWVJV6LXMSEJZMUNWJAYM7WHSHPO3LE5ZBP62RW) shows the rest of the cycle:

| Step                          | Transaction |
| ----------------------------- | ----------- |
| Ada commits 10 XLM            | [`d1baaabc…`](https://stellar.expert/explorer/testnet/tx/d1baaabc454ea6248b976b709601f0d5ffcbfc1a431b61bcc7267d96504ab85b) |
| API attests Ada's finish      | [`d6a7d705…`](https://stellar.expert/explorer/testnet/tx/d6a7d705adc66a749399b1383ff57ad1b6ce8ffbe2e6a8cf8fc73c786aa4fc73) |
| Keeper pays Ada 19 XLM        | [`3c34d478…`](https://stellar.expert/explorer/testnet/tx/3c34d47856ca393d92f804f02ca1e7d39d67958b3fbdb7ea9ed9c9cbace69943) |
| Treasury gets the 1 XLM fee   | [`283503cd…`](https://stellar.expert/explorer/testnet/tx/283503cda88b44ed5fdae7afa4e8bdb973d7035270a69f801986b57cb07e8d2b) |

## Architecture

```mermaid
flowchart LR
  phone["iPhone app<br/>Apple Health steps"] -- "signed proof" --> api["API<br/>proof checks · indexer · keeper"]
  web["Web app"] -- "commit, signed in the wallet" --> contract[("Soroban pool contracts<br/>XLM · USDC")]
  phone -- "commit" --> contract
  api -- "create pools · link phones · attest finishes · pay out" --> contract
  contract -- "events" --> api
  web -- "pools, entries, progress" --> api
```

## Repository

| Path         | What                                                                 |
| ------------ | -------------------------------------------------------------------- |
| `contracts/` | Soroban pool contract (Rust)                                         |
| `server/`    | API: device linking, activity proofs, daily pool keeper (TypeScript) |
| `web/`       | Landing page and web app (Vite + React)                              |
| `ios/`       | iPhone app: records and proves activity (SwiftUI)                    |
| `docs/`      | Screenshots for this README                                          |
| `AGENTS.md`  | Notes for coding agents working in this repository                   |

## Development

Requirements: Rust with the `wasm32v1-none` target, [Stellar CLI](https://developers.stellar.org/docs/tools/cli) v30+,
Node 22.13+, Xcode 26+.

```bash
# Contract: test and build
cargo test --manifest-path contracts/Cargo.toml
stellar contract build --manifest-path contracts/Cargo.toml

# Deploy to testnet (creates and funds keys, writes server/.env)
cd server && npm install && npm run deploy
# Optional: the USDC pools, with the same keys
npm run deploy -- --usdc
# Put a new contract build under the live XLM and USDC contracts
npm run upgrade

# API, indexer and keeper
npm run dev

# Site and web app (copy .env.example to .env; pools name their own contract)
cd ../web && npm install && npm run dev
```

The iPhone app reads `OATH_API_URL` from the target's build settings; each pool names its own contract.
Open `ios/Oath.xcodeproj`, set your team for signing, and run on a device with Apple Health.

Body copy is set in Jeko, which is licensed separately and not in this repository. With a licence, place
`Jeko-Medium.otf` and `Jeko-Bold.ttf` in `ios/Oath/Fonts/` and `web/public/fonts/`; without them both apps fall back to Poppins.

## Deployment

| Host                | Serves                                       |
| ------------------- | -------------------------------------------- |
| `getoath.run`       | `web/dist` (static, SPA fallback to `index.html`) |
| `api.getoath.run`   | `server` (`npm run build && npm start`), with a persistent `DB_PATH` |

The API is one long-running process: it serves requests, follows the contract's events and runs the
daily keeper, all against a SQLite file. Host it where a process stays up and the disk persists, not on
serverless functions. Build the site with `VITE_API_URL=https://api.getoath.run`.

### Railway

`server/railway.json` holds the build, start and health check. On the service:

- **Settings → Source:** Root Directory `/server`, config file `/server/railway.json`.
- **Volume:** mount one at `/data` and set `DB_PATH=/data/oath.db`.
- **Variables:** the keys from `server/.env.example`; Railway provides `PORT`. Set `USDC_POOL_CONTRACT_ID` and
  `USDC_POOL_START_LEDGER` for the USDC pools; without them the API runs the XLM pools only. Set `CROWD_SEED`
  to run the testnet crowd and the demo account.
- **Networking:** add the custom domain `api.getoath.run` and point its CNAME at the target Railway gives.

### App Attest

Phones prove they run the genuine OATH app with Apple's App Attest. When a phone links, it
attests a key; every request it signs afterwards carries an assertion from that key.

- Enable **App Attest** for the `run.getoath.app` App ID in the Apple Developer portal.
- On the API set `APP_ATTEST=required`, `APPLE_TEAM_ID` and `APP_ATTEST_ENV`
  (`production` for TestFlight and App Store builds, `development` for builds run from Xcode).
- The simulator has no App Attest. For local work run the API with `APP_ATTEST=optional`.

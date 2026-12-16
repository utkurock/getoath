<p align="center">
  <img src="docs/images/landing.png" alt="OATH.RUN landing page: Run it or burn it, next to the iPhone app's Today screen" width="100%">
</p>

<h1 align="center">OATH</h1>

<p align="center">
  <b>Run it or burn it.</b> Daily step pools on Stellar.<br>
  <a href="https://getoath.run">getoath.run</a> · Stellar <b>testnet</b>
</p>

Stake XLM on today's steps and move before 23:59 UTC. Everyone who reaches the goal gets their
stake back plus an even split of the stakes of everyone who didn't.

## How it works

<p align="center">
  <img src="docs/images/steps.png" alt="Three steps: commit, move, settle" width="100%">
</p>

1. **Commit.** Pick one of today's pools. Committing locks its stake in the pool contract until the day ends.
2. **Move.** Walk or run before 23:59 UTC. The iPhone app reads the steps from Apple Health and submits a
   signed summary; the API checks it and attests the finish on-chain.
3. **Settle.** Once the proof window closes, finishers are paid their stake plus
   `(missed stakes − 10% protocol fee) ÷ finishers`. If nobody finishes, the stakes go to the treasury.

### Today's pools

A keeper opens four pools every day at 00:00 UTC. Each closes at 23:59 UTC.

| Pool      | Goal         | Stake  |
| --------- | ------------ | ------ |
| 5K Steps  | 5,000 steps  | 10 XLM |
| 10K Steps | 10,000 steps | 20 XLM |
| 15K Steps | 15,000 steps | 30 XLM |
| 20K Steps | 20,000 steps | 50 XLM |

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

## Architecture

```mermaid
flowchart LR
  phone["iPhone app<br/>Apple Health steps"] -- "signed proof" --> api["API<br/>proof checks · indexer · keeper"]
  web["Web app"] -- "commit, signed in the wallet" --> contract[("Soroban<br/>pool contract")]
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

## Development

Requirements: Rust with the `wasm32v1-none` target, [Stellar CLI](https://developers.stellar.org/docs/tools/cli) v30+,
Node 22.13+, Xcode 26+.

```bash
# Contract: test and build
cargo test --manifest-path contracts/Cargo.toml
stellar contract build --manifest-path contracts/Cargo.toml

# Deploy to testnet (creates and funds keys, writes server/.env)
cd server && npm install && npm run deploy

# API, indexer and keeper
npm run dev

# Site and web app (copy .env.example to .env and set VITE_POOL_CONTRACT_ID)
cd ../web && npm install && npm run dev
```

The iPhone app reads `OATH_API_URL` and `OATH_POOL_CONTRACT_ID` from the target's build settings.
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
- **Variables:** the keys from `server/.env.example`; Railway provides `PORT`.
- **Networking:** add the custom domain `api.getoath.run` and point its CNAME at the target Railway gives.

### App Attest

Phones prove they run the genuine OATH app with Apple's App Attest. When a phone links, it
attests a key; every request it signs afterwards carries an assertion from that key.

- Enable **App Attest** for the `run.getoath.app` App ID in the Apple Developer portal.
- On the API set `APP_ATTEST=required`, `APPLE_TEAM_ID` and `APP_ATTEST_ENV`
  (`production` for TestFlight and App Store builds, `development` for builds run from Xcode).
- The simulator has no App Attest. For local work run the API with `APP_ATTEST=optional`.

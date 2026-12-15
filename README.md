# OATH

**Run it or burn it.** Daily distance pools on Stellar.

Commit to a distance, stake XLM, and move before 23:59 UTC. Everyone who
finishes gets their stake back plus an even split of the stakes of everyone
who didn't.

- Site & web app: https://getoath.run
- Network: Stellar **testnet**

## Repository

| Path         | What                                                                  |
| ------------ | --------------------------------------------------------------------- |
| `contracts/` | Soroban pool contract (Rust)                                          |
| `server/`    | API: device linking, activity proofs, daily pool keeper (TypeScript) |
| `web/`       | Landing page and web app (Vite + React)                               |
| `ios/`       | iPhone app: records and proves activity (SwiftUI)                     |

## How a pool works

1. **Commit.** A pool has a goal (meters or steps), a fixed stake and a
   deadline. Committing locks the stake in the pool contract.
2. **Move.** The iPhone app records the activity and submits a signed
   summary. The API checks it and attests the finish on-chain.
3. **Settle.** After the proof window closes, finishers are paid their stake
   plus `(missed stakes − 10% protocol fee) ÷ finishers`. If nobody finishes,
   the stakes go to the treasury.

The web app can browse pools, commit and follow progress, but only a linked
phone can record an activity.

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

### App Attest

Phones prove they run the genuine OATH app with Apple's App Attest. When a phone links, it
attests a key; every request it signs afterwards carries an assertion from that key.

- Enable **App Attest** for the `run.getoath.app` App ID in the Apple Developer portal.
- On the API set `APP_ATTEST=required`, `APPLE_TEAM_ID` and `APP_ATTEST_ENV`
  (`production` for TestFlight and App Store builds, `development` for builds run from Xcode).
- The simulator has no App Attest. For local work run the API with `APP_ATTEST=optional`.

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

import type { ReactNode } from "react";
import { Logo } from "../components/Logo";

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "40px 24px 96px" }}>
      <Logo />
      <h1 className="display" style={{ fontSize: 72, margin: "48px 0 24px" }}>
        {title}
      </h1>
      {children}
    </main>
  );
}

export function Terms() {
  return (
    <Page title="Terms">
      <p>
        OATH is a beta running on the Stellar <b>testnet</b>. Testnet XLM has no monetary value and the network may be
        reset at any time.
      </p>
      <p>
        Committing to a pool locks your stake in the pool contract until settlement. There is no way out once you commit.
        If you meet the goal before the pool closes at 23:59 UTC, you are paid your stake plus an even share of the missed
        stakes, minus a 10% protocol fee on the missed stakes. If you miss it, your stake goes to the finishers, or to the
        treasury when nobody finishes.
      </p>
      <p>
        Activities are checked before a finish is recorded. Proofs that do not look like a person running or walking are
        rejected. The software is provided as is, without warranty of any kind.
      </p>
    </Page>
  );
}

export function Privacy() {
  return (
    <Page title="Privacy">
      <p>
        <b>Your route never leaves your phone.</b> The iPhone app reads GPS, Apple Health and motion data on the device and
        sends only a summary of each activity: start and end time, distance, steps, per-kilometer splits and how long
        the phone detected vehicle or cycling motion.
      </p>
      <p>
        Our server stores that summary, your Stellar address, your phone's public device key and the time it was last
        seen. On-chain, anyone can see which pools an address entered and whether it finished.
      </p>
      <p>
        We do not use analytics or advertising trackers. To remove your device link, unlink the phone from the app's
        Wallet screen. Questions: <a href="mailto:hello@getoath.run">hello@getoath.run</a>.
      </p>
    </Page>
  );
}

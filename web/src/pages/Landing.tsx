import { Link } from "react-router";
import { Logo } from "../components/Logo";
import { CommitScreen, PhoneFrame, RecordScreen, SettledScreen } from "../components/Phone";
import { SplitGrid } from "../components/SplitGrid";
import { Topo } from "../components/Topo";
import { config } from "../lib/config";
import "./landing.css";

// Example pool used to explain the split.
const EXAMPLE = { committed: 128, finished: 97, stake: 50 };
const burned = EXAMPLE.committed - EXAMPLE.finished;
const missed = burned * EXAMPLE.stake;
const afterFee = missed * (1 - config.feePercent / 100);
const share = (Math.floor((afterFee / EXAMPLE.finished) * 100) / 100).toFixed(2);

function TestFlightButton({ className = "btn light" }: { className?: string }) {
  return config.testflightUrl ? (
    <a className={className} href={config.testflightUrl} target="_blank" rel="noreferrer">
      Join the TestFlight
    </a>
  ) : (
    <span className={className} aria-disabled="true" title="The TestFlight opens soon">
      TestFlight soon
    </span>
  );
}

export function Landing() {
  return (
    <div className="landing">
      <header className="hero dark slant-bottom">
        <Topo />
        <nav className="wrap">
          <Logo />
          <ul>
            <li>
              <a href="#how">How it works</a>
            </li>
            <li>
              <a href="#split">The split</a>
            </li>
            <li>
              <a href="#proof">Proof</a>
            </li>
            <li>
              <Link className="btn light small" to="/app">
                Open web app
              </Link>
            </li>
          </ul>
        </nav>
        <div className="wrap hero-grid">
          <div>
            <div className="mono signal">Daily distance pools on Stellar</div>
            <h1 className="display">
              Run it or
              <br />
              burn it.
            </h1>
            <p>
              Commit to a distance, stake XLM, and move before midnight. Everyone who finishes splits the stakes of
              everyone who didn't.
            </p>
            <div className="actions">
              <TestFlightButton />
              <a className="btn ghost" href="#how">
                See how it works
              </a>
            </div>
          </div>
          <div className="phone-slot">
            <PhoneFrame>
              <RecordScreen />
            </PhoneFrame>
          </div>
        </div>
      </header>

      <section className="steps wrap" id="how">
        <h2 className="display section-title">Three steps. One deadline.</h2>
        <div className="steps-grid">
          <article className="step">
            <div className="step-art">
              <PhoneFrame dark={false}>
                <CommitScreen />
              </PhoneFrame>
            </div>
            <div className="mono" style={{ marginTop: 18 }}>
              01
            </div>
            <h3 className="display">Commit</h3>
            <p>Pick a pool: a distance, a stake, a deadline. Your XLM locks in the pool contract until the day ends.</p>
          </article>
          <article className="step">
            <div className="step-art">
              <PhoneFrame>
                <RecordScreen />
              </PhoneFrame>
            </div>
            <div className="mono" style={{ marginTop: 18 }}>
              02
            </div>
            <h3 className="display">Move</h3>
            <p>Run or walk it before 23:59 UTC. The iPhone app records the distance and submits the proof for you.</p>
          </article>
          <article className="step">
            <div className="step-art">
              <PhoneFrame dark={false}>
                <SettledScreen share={share} />
              </PhoneFrame>
            </div>
            <div className="mono" style={{ marginTop: 18 }}>
              03
            </div>
            <h3 className="display">Settle</h3>
            <p>
              Finish and your stake comes back with a share of the missed ones. Miss and yours goes to the people who
              showed up.
            </p>
          </article>
        </div>
      </section>

      <section className="split dark slant-both" id="split">
        <div className="wrap">
          <div className="mono muted">
            The split · example pool · 10K Daily · {EXAMPLE.stake} XLM stake
          </div>
          <div className="split-stats">
            <div>
              <div className="display">{EXAMPLE.committed}</div>
              <div className="mono">Committed</div>
            </div>
            <div>
              <div className="display">{EXAMPLE.finished}</div>
              <div className="mono">Finished</div>
            </div>
            <div>
              <div className="display">{burned}</div>
              <div className="mono">Burned</div>
            </div>
            <div>
              <div className="display signal">+{share}</div>
              <div className="mono">XLM per finisher</div>
            </div>
          </div>
          <SplitGrid finished={EXAMPLE.finished} burned={burned} />
          <p style={{ maxWidth: 560, marginTop: 28 }}>
            {burned} missed stakes add up to {missed.toLocaleString("en-US")} XLM. After the {config.feePercent}%
            protocol fee, {afterFee.toLocaleString("en-US")} XLM is split evenly between the {EXAMPLE.finished} who
            finished. If nobody finishes, the stakes go to the treasury.
          </p>
        </div>
      </section>

      <section className="proof wrap" id="proof">
        <div className="proof-grid">
          <div>
            <h2 className="display">
              Follow it anywhere.
              <br />
              Prove it from your phone.
            </h2>
            <p style={{ maxWidth: 460 }}>
              The web app and the iPhone app share one wallet and one account. Only the phone can record an activity,
              so a pool can't be entered until a phone is linked and sharing its data.
            </p>
            <Link className="btn" to="/app/link" style={{ marginTop: 16 }}>
              Link a phone
            </Link>
          </div>
          <div style={{ display: "grid", gap: 14 }}>
            <div className="card dark" style={{ borderColor: "var(--ink)" }}>
              <div className="mono signal">iPhone app · source of truth</div>
              <h3 className="display">Records and proves</h3>
              <p style={{ margin: 0 }}>
                Tracks runs and walks with GPS, Apple Health and motion data. Signs each result and submits it to the
                pool. Your route never leaves the phone.
              </p>
            </div>
            <div className="card">
              <div className="mono">Web app · the big screen</div>
              <h3 className="display">Shows and manages</h3>
              <p style={{ margin: 0 }}>
                Browse and commit to pools, follow today's progress live, check settlements and your wallet. It never
                records an activity.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="cta dark">
        <Topo seed={4} />
        <div className="wrap" style={{ position: "relative" }}>
          <h2 className="display">
            Today's pools
            <br />
            close at 23:59.
          </h2>
          <p style={{ maxWidth: 420 }}>The iOS beta is on TestFlight. Install it, link your wallet, and make your first oath.</p>
          <div className="actions">
            <TestFlightButton />
            <Link className="btn ghost" to="/app">
              Browse pools
            </Link>
          </div>
          <div className="footer mono">
            <span>OATH · built on Stellar · testnet</span>
            <span>
              <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link> ·{" "}
              <a href="mailto:hello@getoath.run">Contact</a>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Logo } from "../components/Logo";
import { CommitScreen, PhoneFrame, RecordScreen, SettledScreen } from "../components/Phone";
import { SplitGrid } from "../components/SplitGrid";
import { Topo } from "../components/Topo";
import { type Pool, api } from "../lib/api";
import { config } from "../lib/config";
import { clock, goalBadge, xlmShort } from "../lib/format";
import { nextClose, useNow } from "../lib/hooks";
import { useCountUp, useInView, useReveal } from "../lib/motion";
import { ThemeSwitch } from "../lib/theme";
import "./landing.css";

// Example pool used to explain the split.
const EXAMPLE = { committed: 128, finished: 97, stake: 50 };
const burned = EXAMPLE.committed - EXAMPLE.finished;
const missed = burned * EXAMPLE.stake;
const afterFee = missed * (1 - config.feePercent / 100);
const share = Math.floor((afterFee / EXAMPLE.finished) * 100) / 100;

const delay = (d: number) => ({ "--d": `${d}ms` }) as CSSProperties;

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

function Countdown() {
  const now = useNow();
  return (
    <span className="countdown mono">
      <span className="dot blink" /> Pools close in <b>{clock(nextClose(now) - now)}</b>
    </span>
  );
}

const FALLBACK = ["10K Daily · 50 XLM", "5K Walk · 20 XLM", "15K Steps · 10 XLM", "Half Sunday · 200 XLM"];

/** Scrolling band of today's pools, live from the API when it answers. */
function Ticker() {
  const [pools, setPools] = useState<Pool[]>([]);
  useEffect(() => {
    api.pools().then((r) => setPools(r.pools.filter((p) => p.status === "open")), () => undefined);
  }, []);
  const items = pools.length
    ? pools.map((p) => `${goalBadge(p.kind, p.goal)} ${p.name.replace(/^\d+K\s*/i, "")} · ${xlmShort(p.stake)} XLM · ${p.committed} in`)
    : FALLBACK;
  const row = [...items, ...items, ...items];
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track">
        {[0, 1].map((copy) => (
          <div className="ticker-row" key={copy}>
            {row.map((text, i) => (
              <span key={i}>
                {text}
                <i className="ticker-dot" />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function SplitStats() {
  const [ref, seen] = useInView<HTMLDivElement>(0.3);
  const committed = useCountUp(EXAMPLE.committed, seen);
  const finished = useCountUp(EXAMPLE.finished, seen);
  const burn = useCountUp(burned, seen);
  const per = useCountUp(share, seen, 1800, 2);
  return (
    <div ref={ref}>
      <div className="split-stats">
        <div>
          <div className="display">{committed}</div>
          <div className="mono">Committed</div>
        </div>
        <div>
          <div className="display">{finished}</div>
          <div className="mono">Finished</div>
        </div>
        <div>
          <div className="display">{burn}</div>
          <div className="mono">Burned</div>
        </div>
        <div>
          <div className="display signal">+{per}</div>
          <div className="mono">XLM per finisher</div>
        </div>
      </div>
      <div className={seen ? "in" : undefined}>
        <SplitGrid finished={EXAMPLE.finished} burned={burned} animate />
      </div>
    </div>
  );
}

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  useReveal(root);

  // Cursor parallax for the hero contours.
  function onMove(e: MouseEvent<HTMLElement>) {
    const el = e.currentTarget;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty("--mx", String(clientX / window.innerWidth - 0.5));
      el.style.setProperty("--my", String(clientY / window.innerHeight - 0.5));
    });
  }

  return (
    <div className="landing" ref={root}>
      <header className="hero dark slant-bottom" onMouseMove={onMove}>
        <Topo animated />
        <nav className="wrap rise" style={delay(0)}>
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
            <div className="mono signal rise" style={delay(100)}>
              Daily distance pools on Stellar
            </div>
            <h1 className="display">
              <span className="line">
                <span style={delay(180)}>Run it or</span>
              </span>
              <span className="line">
                <span style={delay(300)}>
                  <span className="burn">burn it.</span>
                </span>
              </span>
            </h1>
            <p className="rise" style={delay(480)}>
              Stake XLM on today's distance. Finish, and split the stakes of everyone who didn't.
            </p>
            <div className="actions rise" style={delay(580)}>
              <TestFlightButton />
              <a className="btn ghost" href="#how">
                See how it works
              </a>
            </div>
            <div className="rise" style={delay(700)}>
              <Countdown />
            </div>
          </div>
          <div className="phone-slot rise" style={delay(400)}>
            <div className="float">
              <PhoneFrame>
                <RecordScreen live />
              </PhoneFrame>
            </div>
          </div>
        </div>
      </header>

      <Ticker />

      <section className="steps wrap" id="how">
        <h2 className="display section-title reveal">Three steps. One deadline.</h2>
        <div className="steps-grid">
          {[
            {
              n: "01",
              title: "Commit",
              text: "Pick a distance and a stake. Your XLM locks until the day ends.",
              art: (
                <PhoneFrame dark={false}>
                  <CommitScreen />
                </PhoneFrame>
              ),
            },
            {
              n: "02",
              title: "Move",
              text: "Run or walk before 23:59 UTC. The iPhone app proves it.",
              art: (
                <PhoneFrame>
                  <RecordScreen />
                </PhoneFrame>
              ),
            },
            {
              n: "03",
              title: "Settle",
              text: "Finish: stake back plus a share. Miss: it goes to the finishers.",
              art: (
                <PhoneFrame dark={false}>
                  <SettledScreen share={share.toFixed(2)} />
                </PhoneFrame>
              ),
            },
          ].map((step, i) => (
            <article className="step reveal" style={delay(i * 120)} key={step.n}>
              <div className="step-art">{step.art}</div>
              <div className="mono" style={{ marginTop: 18 }}>
                {step.n}
              </div>
              <h3 className="display">{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="split dark slant-both" id="split">
        <Topo seed={3} opacity={0.08} animated />
        <div className="wrap" style={{ position: "relative" }}>
          <div className="mono muted reveal">
            The split · example pool · 10K Daily · {EXAMPLE.stake} XLM stake
          </div>
          <SplitStats />
          <p className="reveal" style={{ maxWidth: 560, marginTop: 28 }}>
            {burned} missed stakes = {missed.toLocaleString("en-US")} XLM. After the {config.feePercent}% fee,{" "}
            {afterFee.toLocaleString("en-US")} XLM is split between the {EXAMPLE.finished} finishers.
          </p>
        </div>
      </section>

      <section className="proof wrap" id="proof">
        <div className="proof-grid">
          <div className="reveal">
            <h2 className="display">
              Follow it anywhere.
              <br />
              Prove it from your phone.
            </h2>
            <p style={{ maxWidth: 460 }}>One wallet, two screens. Only the phone can record, so pools open once it's linked.</p>
            <Link className="btn" to="/app/link" style={{ marginTop: 16 }}>
              Link a phone
            </Link>
          </div>
          <div style={{ display: "grid", gap: 14 }}>
            <div className="card dark reveal" style={{ ...delay(100), borderColor: "var(--ink)" }}>
              <div className="mono signal">iPhone app · source of truth</div>
              <h3 className="display">Records and proves</h3>
              <p style={{ margin: 0 }}>GPS, Apple Health and motion. Your route never leaves the phone.</p>
            </div>
            <div className="card reveal" style={delay(220)}>
              <div className="mono">Web app · the big screen</div>
              <h3 className="display">Shows and manages</h3>
              <p style={{ margin: 0 }}>Browse pools, commit, follow today live, check payouts.</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="cta dark" onMouseMove={onMove}>
        <Topo seed={4} animated />
        <div className="wrap" style={{ position: "relative" }}>
          <h2 className="display reveal">
            Today's pools
            <br />
            close at 23:59.
          </h2>
          <div className="reveal" style={delay(120)}>
            <Countdown />
          </div>
          <div className="actions reveal" style={delay(200)}>
            <TestFlightButton />
            <Link className="btn ghost" to="/app">
              Browse pools
            </Link>
          </div>
          <div className="footer mono">
            <span>OATH · built on Stellar · testnet</span>
            <ThemeSwitch />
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

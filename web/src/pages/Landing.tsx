import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { CommitScreen, IPhone, PoolsScreen, SettledScreen, TodayScreen, WalletScreen } from "../components/Phone";
import { SectionLink, SiteFooter, SiteNav } from "../components/Site";
import { SplitFlow } from "../components/SplitFlow";
import { Topo } from "../components/Topo";
import { type Pool, api } from "../lib/api";
import { config } from "../lib/config";
import { clock, goalBadge, xlmShort } from "../lib/format";
import { nextClose, useNow } from "../lib/hooks";
import { scrollToSection, useReveal, useScrollTrack } from "../lib/motion";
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

const FALLBACK = ["5K Steps · 10 XLM", "10K Steps · 20 XLM", "15K Steps · 30 XLM", "20K Steps · 50 XLM"];

/** A slanted orange band that scrolls `items` past, forever. */
function Ticker({ items, className = "" }: { items: string[]; className?: string }) {
  const row = [...items, ...items, ...items];
  return (
    <div className={`ticker ${className}`} aria-hidden="true">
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

/** Today's pools, live from the API when it answers. */
function PoolTicker() {
  const [pools, setPools] = useState<Pool[]>([]);
  useEffect(() => {
    api.pools().then((r) => setPools(r.pools.filter((p) => p.status === "open")), () => undefined);
  }, []);
  const items = pools.length
    ? pools.map((p) => `${goalBadge(p.kind, p.goal)} ${p.name.replace(/^\d+K\s*/i, "")} · ${xlmShort(p.stake)} XLM · ${p.committed} in`)
    : FALLBACK;
  return <Ticker className="on-bottom" items={items} />;
}

/** The closing band: when today's pools close, and how long is left. */
function ClosingTicker() {
  const now = useNow();
  return (
    <Ticker
      className="on-top closing"
      items={["Today's pools close at 23:59 UTC", `${clock(nextClose(now) - now)} left`]}
    />
  );
}

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  useReveal(root);

  // Arriving with a section to show, from the menu on another page or an old /#split link: glide
  // there once the page has laid out, and keep the address clean.
  const { state } = useLocation();
  useEffect(() => {
    const section = (state as { section?: string } | null)?.section ?? window.location.hash.slice(1);
    if (!section) return;
    if (window.location.hash) history.replaceState(history.state, "", "/");
    const frame = requestAnimationFrame(() => scrollToSection(section));
    return () => cancelAnimationFrame(frame);
  }, [state]);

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
      <div className="edge">
        <header className="hero dark slant-bottom" onMouseMove={onMove}>
          <Topo opacity={0.08} animated />
          <SiteNav className="rise" style={delay(0)} />
          <div className="wrap hero-grid">
            <div>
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
                Stake XLM on today's steps. Hit your goal, and split the stakes of everyone who didn't.
              </p>
              <div className="actions rise" style={delay(580)}>
                <TestFlightButton />
                <SectionLink className="btn ghost" id="how">
                  See how it works
                </SectionLink>
              </div>
            </div>
            <div className="hero-phone rise" style={delay(400)}>
              <IPhone>
                <TodayScreen live />
              </IPhone>
            </div>
          </div>
        </header>
        <PoolTicker />
      </div>

      <StepsSection />

      <section className="split dark slant-both" id="split">
        <div className="wrap" style={{ position: "relative" }}>
          <div className="split-head">
            <div>
              <div className="mono muted reveal">
                The split · example pool · 20K Steps · {EXAMPLE.stake} XLM stake
              </div>
              <h2 className="display section-title reveal">
                Miss it, and it pays the <span className="burn on-reveal">finishers.</span>
              </h2>
            </div>
          </div>
          <SplitFlow committed={EXAMPLE.committed} finished={EXAMPLE.finished} stake={EXAMPLE.stake} feePercent={config.feePercent} />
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
          <div className="phone-pair proof-phones reveal" style={delay(100)}>
            <IPhone>
              <PoolsScreen />
            </IPhone>
            <IPhone>
              <WalletScreen />
            </IPhone>
          </div>
          <div className="proof-cards">
            <div className="card dark reveal" style={{ ...delay(100), borderColor: "var(--ink)" }}>
              <div className="mono signal">iPhone app · source of truth</div>
              <h3 className="display">Records and proves</h3>
              <p style={{ margin: 0 }}>Steps from Apple Health and motion, checked on the phone.</p>
            </div>
            <div className="card reveal" style={delay(220)}>
              <div className="mono">Web app · the big screen</div>
              <h3 className="display">Shows and manages</h3>
              <p style={{ margin: 0 }}>Browse pools, commit, follow today live, check payouts.</p>
            </div>
          </div>
        </div>
      </section>

      <div className="edge">
        <ClosingTicker />
        <footer className="cta dark" onMouseMove={onMove}>
          <Topo seed={4} opacity={0.08} animated />
          <div className="wrap" style={{ position: "relative" }}>
            <h2 className="display reveal">
              <span className="nowrap">Show up or</span> <span className="signal nowrap">pay up.</span>
            </h2>
            <div className="actions reveal" style={delay(200)}>
              <TestFlightButton />
              <Link className="btn ghost" to="/app">
                Browse pools
              </Link>
            </div>
            <SiteFooter />
          </div>
        </footer>
      </div>
    </div>
  );
}

/**
 * How it works in three cards. On a phone the section holds still while you scroll and the cards
 * slide past sideways, one coming to the front at a time.
 */
function StepsSection() {
  const pin = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  useScrollTrack(pin, stage, track);

  return (
    <section className="steps wrap" id="how">
      <div className="steps-pin" ref={pin}>
        <div className="steps-stage" ref={stage}>
          <h2 className="display section-title reveal">
            Three steps. <span className="signal">One deadline.</span>
          </h2>
          <div className="steps-grid" ref={track}>
            {[
              {
                n: "01",
                title: "Commit",
                text: "Pick 5K, 10K, 15K or 20K steps and stake on it. Your XLM locks until the day ends.",
                art: (
                  <IPhone statusBar={false}>
                    <CommitScreen />
                  </IPhone>
                ),
              },
              {
                n: "02",
                title: "Move",
                text: "Walk or run before 23:59 UTC. Your iPhone counts the steps and proves them.",
                art: (
                  <IPhone>
                    <TodayScreen />
                  </IPhone>
                ),
              },
              {
                n: "03",
                title: "Settle",
                text: "Finish: stake back plus a share. Miss: it goes to the finishers.",
                art: (
                  <IPhone>
                    <SettledScreen share={share} />
                  </IPhone>
                ),
              },
            ].map((step, i) => (
              <article className="step reveal" style={delay(i * 120)} key={step.n}>
                <div className="step-art">{step.art}</div>
                <div className="step-n">{step.n}</div>
                <h3 className="display">{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
          <div className="steps-progress" aria-hidden="true">
            <span />
          </div>
        </div>
      </div>
    </section>
  );
}

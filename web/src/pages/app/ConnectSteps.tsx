import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

/** Wallets the picker offers first. Varial was called Freighter until October 2026. */
const WALLETS = ["Varial", "xBull", "Lobstr", "Albedo", "Hana", "Rabet"];

const STEP_MS = 4200;

interface Step {
  tab: string;
  title: string;
  text: ReactNode;
  art: ReactNode;
}

const STEPS: Step[] = [
  {
    tab: "Wallet",
    title: "Pick a wallet",
    text: (
      <>
        Any Stellar wallet works: {WALLETS.join(", ")} and more. Set it to <b>Testnet</b>.
      </>
    ),
    art: (
      <svg viewBox="0 0 240 150">
        {WALLETS.slice(0, 4).map((name, i) => (
          <g key={name} className="art-card" style={{ animationDelay: `${i * 0.15}s` }}>
            <rect
              x="30"
              y={12 + i * 32}
              width="150"
              height="26"
              fill="var(--surface)"
              stroke={i === 0 ? "var(--signal)" : "currentColor"}
              strokeWidth={i === 0 ? 3 : 1.5}
            />
            <text x="42" y={30 + i * 32} fill="currentColor" style={{ font: "800 italic 15px var(--display)", textTransform: "uppercase" }}>
              {name}
            </text>
            <circle cx="166" cy={25 + i * 32} r="5" fill={i === 0 ? "var(--signal)" : "none"} stroke="currentColor" strokeWidth="1.5" />
          </g>
        ))}
        <polygon className="art-blink" points="190,14 238,14 232,32 184,32" fill="var(--signal)" />
        <text x="191" y="27" fill="#fff" style={{ font: "700 9px var(--body)", letterSpacing: "0.1em" }}>
          TESTNET
        </text>
      </svg>
    ),
  },
  {
    tab: "Account",
    title: "Same account",
    text: "Use the Stellar account the OATH app on your iPhone created, so both screens share one wallet.",
    art: (
      <svg viewBox="0 0 240 150">
        <rect x="22" y="18" width="62" height="118" rx="12" fill="none" stroke="currentColor" strokeWidth="3" />
        <rect x="42" y="25" width="22" height="6" rx="3" fill="currentColor" />
        <rect x="118" y="30" width="104" height="70" rx="4" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M106 110h128" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <text x="53" y="82" textAnchor="middle" fill="currentColor" style={{ font: "500 9px var(--body)" }}>
          GA3Q…2IV5
        </text>
        <text x="170" y="69" textAnchor="middle" fill="currentColor" style={{ font: "500 11px var(--body)" }}>
          GA3Q…2IV5
        </text>
        <path className="art-flow" d="M86 78h30" stroke="var(--signal)" strokeWidth="4" strokeLinecap="round" />
        <circle className="art-ping" cx="170" cy="86" r="5" fill="var(--signal)" />
        <circle className="art-ping" cx="53" cy="98" r="5" fill="var(--signal)" style={{ animationDelay: "0.6s" }} />
      </svg>
    ),
  },
  {
    tab: "Link",
    title: "Connect & link",
    text: "Connect here, then scan the code with your phone to link it. Only the phone records.",
    art: (
      <svg viewBox="0 0 240 150">
        <rect x="18" y="20" width="112" height="78" rx="4" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M6 110h136" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        {[0, 1, 2, 3, 4].flatMap((r) =>
          [0, 1, 2, 3, 4].map((c) =>
            (r * 7 + c * 3) % 4 === 0 || (r < 2 && c < 2) || (r < 2 && c > 2) || (r > 2 && c < 2) ? (
              <rect key={`${r}${c}`} x={50 + c * 10} y={28 + r * 12} width="8" height="9" fill="currentColor" />
            ) : null,
          ),
        )}
        <g className="art-phone">
          <rect x="156" y="26" width="58" height="108" rx="11" fill="var(--surface)" stroke="currentColor" strokeWidth="3" />
          <rect x="166" y="46" width="38" height="38" fill="none" stroke="var(--signal)" strokeWidth="2" strokeDasharray="8 22" />
          <rect className="art-scan" x="166" y="46" width="38" height="3" fill="var(--signal)" />
          <path className="art-check" d="M172 106l8 8 16-16" fill="none" stroke="var(--signal)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    ),
  },
];

/** The three steps to the web app, one at a time: tabs on top fill as each step plays, a click holds one. */
export function ConnectSteps() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), STEP_MS);
    return () => clearTimeout(id);
  }, [step, playing]);

  const current = STEPS[step]!;
  return (
    <div className="stepper" style={{ "--step-ms": `${STEP_MS}ms` } as CSSProperties}>
      <div className="stepper-tabs" role="tablist" aria-label="Three steps">
        {STEPS.map((s, i) => (
          <button
            key={s.tab}
            type="button"
            role="tab"
            aria-selected={i === step}
            className={i < step ? "done" : i === step ? (playing ? "active playing" : "active") : undefined}
            onClick={() => {
              setStep(i);
              setPlaying(false);
            }}
          >
            {/* Keyed by step so the fill restarts each time the step comes round. */}
            <span className="stepper-bar">
              <i key={i === step ? step : "idle"} />
            </span>
            <span className="connect-n">0{i + 1}</span>
            <span className="stepper-tab">{s.tab}</span>
          </button>
        ))}
      </div>
      <div className="stepper-card" role="tabpanel" key={step}>
        <div className="stepper-art" aria-hidden="true">
          {current.art}
        </div>
        <div className="connect-n">0{step + 1} / 03</div>
        <h3 className="display">{current.title}</h3>
        <p>{current.text}</p>
      </div>
    </div>
  );
}

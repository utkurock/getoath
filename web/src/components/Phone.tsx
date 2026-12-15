import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { clock } from "../lib/format";
import { nextClose } from "../lib/hooks";
import { prefersReducedMotion } from "../lib/motion";
import { SplitGrid } from "./SplitGrid";
import { Topo } from "./Topo";

/** Marketing mockups of the iPhone app. Sizes use container units so they scale with the frame. */
export function PhoneFrame({ children, dark = true, style }: { children: ReactNode; dark?: boolean; style?: CSSProperties }) {
  return (
    <div
      aria-hidden="true"
      className="mock-light"
      style={{
        containerType: "inline-size",
        width: "100%",
        maxWidth: 300,
        aspectRatio: "9 / 18.5",
        border: `6px solid ${dark ? "#fff" : "var(--ink)"}`,
        borderRadius: 36,
        overflow: "hidden",
        background: dark ? "var(--ink)" : "#fff",
        color: dark ? "#fff" : "var(--ink)",
        position: "relative",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

const cq = (n: number) => `${n}cqw`;
const mono: CSSProperties = { fontFamily: "var(--mono)", textTransform: "uppercase", letterSpacing: "0.1em", fontSize: cq(3.2) };
const disp: CSSProperties = {
  fontFamily: "var(--display)",
  fontWeight: 800,
  fontStyle: "italic",
  textTransform: "uppercase",
  lineHeight: 0.86,
};
const skewBtn = (bg: string, fg: string): CSSProperties => ({
  ...disp,
  background: bg,
  color: fg,
  fontSize: cq(6),
  textAlign: "center",
  padding: `${cq(3.5)} 0`,
  clipPath: "polygon(6% 0, 100% 0, 94% 100%, 0 100%)",
});

/** Seconds since mount, ticking while `live`. */
function useTicker(live: boolean): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!live || prefersReducedMotion()) return;
    const id = setInterval(() => setT((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, [live]);
  return t;
}

function MapArt({ live }: { live: boolean }) {
  return (
    <svg viewBox="0 0 300 190" width="100%" style={{ display: "block", background: "#161616" }}>
      {Array.from({ length: 14 }, (_, i) => (
        <line key={`v${i}`} x1={i * 24 - 10} y1={0} x2={i * 24 + 20} y2={190} stroke="#262626" strokeWidth={5} />
      ))}
      {Array.from({ length: 9 }, (_, i) => (
        <line key={`h${i}`} x1={0} y1={i * 24 + 8} x2={300} y2={i * 24 - 8} stroke="#262626" strokeWidth={5} />
      ))}
      <path d="M0 160 C80 150 120 175 300 185" stroke="#0a0a0a" strokeWidth={16} fill="none" />
      <polyline
        className={live ? "route-draw" : undefined}
        pathLength={100}
        points="16,128 110,108 104,66 250,38"
        fill="none"
        stroke="#fff"
        strokeWidth={4}
        strokeLinejoin="round"
      />
      <circle cx={16} cy={128} r={6} fill="#161616" stroke="#fff" strokeWidth={3} />
      <circle className={live ? "ping" : undefined} cx={250} cy={38} r={14} fill="var(--signal)" opacity={0.3} />
      <circle cx={250} cy={38} r={7} fill="var(--signal)" />
    </svg>
  );
}

function PaceChart({ live }: { live: boolean }) {
  const pts = [62, 48, 40, 60, 72, 46, 58];
  return (
    <svg viewBox="0 0 300 90" width="100%">
      <polyline
        className={live ? "route-draw slow" : undefined}
        pathLength={100}
        points={pts.map((y, i) => `${10 + i * 46},${y}`).join(" ")}
        fill="none"
        stroke="#fff"
        strokeWidth={2.5}
      />
      {pts.map((y, i) => (
        <circle key={i} cx={10 + i * 46} cy={y} r={5} fill={i === 6 ? "var(--signal)" : "#fff"} />
      ))}
      <line x1={0} y1={86} x2={300} y2={86} stroke="#333" />
    </svg>
  );
}

/** The recording screen. `live` makes the run tick: distance, time and the real countdown to 23:59 UTC. */
export function RecordScreen({ live = false }: { live?: boolean }) {
  const t = useTicker(live);
  const now = Math.floor(Date.now() / 1000);
  // Played at 8x so the numbers move: 5:48 / km.
  const km = Math.min(6.42 + (t * 8) / 348, 9.99);
  const elapsed = 37 * 60 + 14 + t * 8;
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return (
    <div style={{ padding: `${cq(6)} 0`, display: "grid", gap: cq(3) }}>
      <div style={{ ...mono, display: "flex", justifyContent: "space-between", padding: `0 ${cq(6)}` }}>
        <span>
          <span className="dot" style={{ marginRight: cq(2) }} />
          10K Daily · Recording
        </span>
        <span style={{ color: "#8d8d8d" }}>GPS locked</span>
      </div>
      <div style={{ clipPath: "polygon(0 6%, 100% 0, 100% 94%, 0 100%)" }}>
        <MapArt live={live} />
      </div>
      <div style={{ padding: `0 ${cq(6)}`, display: "flex", alignItems: "end", justifyContent: "space-between" }}>
        <span style={{ ...disp, fontSize: cq(26), fontVariantNumeric: "tabular-nums" }}>{km.toFixed(2)}</span>
        <span style={{ ...mono, textAlign: "right" }}>
          km
          <br />
          of 10.00
        </span>
      </div>
      <div style={{ padding: `0 ${cq(6)}` }}>
        <PaceChart live={live} />
      </div>
      <div style={{ padding: `0 ${cq(6)}`, display: "grid", gridTemplateColumns: "repeat(3, 1fr)" }}>
        {[
          [fmt(elapsed), "Time"],
          ["5:48", "Avg pace"],
          [(10 - km).toFixed(2), "Km to go"],
        ].map(([v, l]) => (
          <div key={l}>
            <div style={{ ...disp, fontSize: cq(9) }}>{v}</div>
            <div style={{ ...mono, color: "#8d8d8d", fontSize: cq(2.6) }}>{l}</div>
          </div>
        ))}
      </div>
      <div style={{ ...mono, display: "flex", justifyContent: "space-between", padding: `${cq(3)} ${cq(6)} 0` }}>
        <span>50 XLM at risk</span>
        <span className="signal">{live ? clock(nextClose(now) - now) : "05:12:44"} left</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: cq(3), padding: `0 ${cq(6)}` }}>
        <div style={skewBtn("#fff", "var(--ink)")}>Pause</div>
        <div style={skewBtn("#2a2a2a", "#fff")}>Finish</div>
      </div>
    </div>
  );
}

export function CommitScreen() {
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div
        style={{
          position: "relative",
          background: "var(--ink)",
          color: "#fff",
          padding: `${cq(8)} ${cq(6)} ${cq(14)}`,
          clipPath: "polygon(0 0, 100% 0, 100% 86%, 0 100%)",
        }}
      >
        <Topo seed={2} />
        <div style={{ ...mono, textAlign: "right", position: "relative" }}>Pool · closes 23:59</div>
        <div style={{ ...disp, fontSize: cq(22), marginTop: cq(5), position: "relative" }}>
          5K
          <br />
          Walk
        </div>
        <div style={{ ...mono, marginTop: cq(3), position: "relative" }}>342 in · pot 6,840 XLM</div>
      </div>
      <div style={{ padding: `${cq(2)} ${cq(6)}`, display: "grid", gap: cq(3), color: "var(--ink)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end" }}>
          <div>
            <div style={mono}>Your stake</div>
            <div style={{ ...disp, fontSize: cq(12) }}>20 XLM</div>
          </div>
          <div style={{ ...mono, textAlign: "right" }}>
            Balance
            <br />
            <b>412.50 XLM</b>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: cq(3) }}>
          <div style={{ background: "var(--ink)", color: "#fff", padding: cq(4) }}>
            <div style={{ ...mono, fontSize: cq(2.6) }}>5.00 km</div>
            <div style={{ ...disp, fontSize: cq(9), margin: `${cq(2)} 0` }}>Stake back</div>
            <div style={{ fontSize: cq(3.2) }}>Plus a share of missed stakes.</div>
          </div>
          <div
            style={{
              border: "2px solid var(--ink)",
              padding: cq(4),
              background: "repeating-linear-gradient(-55deg, #fff 0 6px, #e8e8e8 6px 7px)",
            }}
          >
            <div style={{ ...mono, fontSize: cq(2.6) }}>Miss 23:59</div>
            <div style={{ ...disp, fontSize: cq(9), margin: `${cq(2)} 0` }}>Stake burns</div>
            <div style={{ fontSize: cq(3.2) }}>Split between everyone who finished.</div>
          </div>
        </div>
        <div style={{ ...skewBtn("var(--ink)", "#fff"), marginTop: cq(2) }}>Commit 20 XLM</div>
        <div style={{ fontSize: cq(3), textAlign: "center" }}>Locked until settlement.</div>
      </div>
    </div>
  );
}

export function SettledScreen({ share }: { share: string }) {
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: "#fff" }}>
      <div
        style={{
          position: "relative",
          background: "var(--ink)",
          color: "#fff",
          padding: `${cq(8)} ${cq(6)} ${cq(12)}`,
          clipPath: "polygon(0 0, 100% 0, 100% 84%, 0 100%)",
        }}
      >
        <Topo seed={3} />
        <div style={{ ...mono, position: "relative" }}>10K Daily · settled</div>
        <div style={{ ...disp, fontSize: cq(13), marginTop: cq(4), position: "relative" }}>Oath kept.</div>
        <div style={{ ...disp, fontSize: cq(24), color: "var(--signal)", position: "relative" }}>+{share}</div>
        <div style={{ ...mono, position: "relative" }}>XLM on top of your 50</div>
      </div>
      <div style={{ padding: `${cq(2)} ${cq(6)}`, display: "grid", gap: cq(3), color: "var(--ink)" }}>
        <SplitGrid finished={97} burned={31} columns={16} color="var(--ink)" burnColor="var(--ink)" />
        <div style={{ fontSize: cq(3.2), display: "grid", gap: cq(1.5), borderTop: "2px solid var(--ink)", paddingTop: cq(2) }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Stake returned</span>
            <b>50.00 XLM</b>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Share of missed stakes</span>
            <b>+{share} XLM</b>
          </div>
        </div>
        <div style={{ ...skewBtn("var(--ink)", "#fff"), marginTop: cq(2) }}>Commit for tomorrow</div>
      </div>
    </div>
  );
}

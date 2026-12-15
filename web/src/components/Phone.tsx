import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { config } from "../lib/config";
import { clock } from "../lib/format";
import { nextClose } from "../lib/hooks";
import { prefersReducedMotion } from "../lib/motion";
import { Topo } from "./Topo";
import "./phone.css";

/**
 * Marketing mockups of the iPhone app, drawn after its SwiftUI screens. Everything is sized in
 * iOS points on a 393 × 852 pt display, so values read straight across from the Swift source.
 * Screens follow the site's light or dark theme, as the app follows the phone's.
 */
const pt = (n: number) => `calc(var(--pt) * ${n})`;

const MUTED_DARK = "var(--muted-dark)";
const SECONDARY = "var(--muted)";
const SIGNAL = "var(--signal)";

// The story the screens tell: today's 10K Daily is under way after a payout yesterday.
const BALANCE = "9,944.38";
const POOL = { name: "10K Daily", goal: 10, stake: 50, committed: 128, finished: 84 };

// ---- primitives ------------------------------------------------------------------------------

const display = (size: number): CSSProperties => ({
  fontFamily: "var(--display)",
  fontWeight: 800,
  fontStyle: "italic",
  textTransform: "uppercase",
  fontSize: pt(size),
  lineHeight: 0.88,
  letterSpacing: "-0.01em",
  whiteSpace: "nowrap",
});

const mono = (size = 12, weight = 400): CSSProperties => ({
  fontFamily: "var(--mono)",
  fontWeight: weight,
  fontSize: pt(size),
  letterSpacing: pt(1.4),
  textTransform: "uppercase",
  lineHeight: 1.3,
  whiteSpace: "nowrap",
});

const tabular: CSSProperties = { fontVariantNumeric: "tabular-nums" };

/** The brand's parallelogram, `inset` pt from each corner. */
const slant = (inset: number) => `polygon(${pt(inset)} 0, 100% 0, calc(100% - ${pt(inset)}) 100%, 0 100%)`;

/** A parallelogram outline `width` pt thick. */
function slantRing(inset: number, width: number) {
  const [i, w, iw] = [pt(inset), pt(width), pt(inset + width)];
  return `polygon(evenodd, ${i} 0, 100% 0, calc(100% - ${i}) 100%, 0 100%, ${i} 0, ${iw} ${w}, calc(100% - ${w}) ${w}, calc(100% - ${iw}) calc(100% - ${w}), ${w} calc(100% - ${w}), ${iw} ${w})`;
}

/** A rectangle whose bottom edge rises to the right. */
const slantBottom = (drop: number) => `polygon(0 0, 100% 0, 100% calc(100% - ${pt(drop)}), 0 100%)`;

function D({ size, children, style }: { size: number; children: ReactNode; style?: CSSProperties }) {
  return <div style={{ ...display(size), ...style }}>{children}</div>;
}

function M({ size = 12, weight, children, style }: { size?: number; weight?: number; children: ReactNode; style?: CSSProperties }) {
  return <div style={{ ...mono(size, weight), ...style }}>{children}</div>;
}

const layer: CSSProperties = { position: "absolute", inset: 0, zIndex: -1 };

/** A slanted shape with an optional outline; `glass` blurs what lies behind it. */
function SlantBox({
  inset,
  fill,
  stroke,
  strokeWidth = 1.5,
  glass = false,
  style,
  children,
}: {
  inset: number;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  glass?: boolean;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  return (
    <div style={{ position: "relative", isolation: "isolate", ...style }}>
      <span className={glass ? "mock-glass" : undefined} style={{ ...layer, background: fill, clipPath: slant(inset) }} />
      {stroke && <span style={{ ...layer, background: stroke, clipPath: slantRing(inset, strokeWidth) }} />}
      {children}
    </div>
  );
}

function SlantButton({ bg, fg, height = 64, size = 26, children }: { bg: string; fg: string; height?: number; size?: number; children: ReactNode }) {
  return (
    <div style={{ ...display(size), height: pt(height), display: "grid", placeItems: "center", background: bg, color: fg, clipPath: slant(16) }}>
      {children}
    </div>
  );
}

/** Small slanted Liquid Glass control: balance, back, menus. */
function GlassChip({ dark = false, children }: { dark?: boolean; children: ReactNode }) {
  return (
    <SlantBox
      inset={9}
      glass
      fill={dark ? "rgba(255,255,255,0.12)" : "color-mix(in srgb, var(--paper) 55%, transparent)"}
      stroke={dark ? "rgba(255,255,255,0.25)" : "color-mix(in srgb, var(--ink) 85%, transparent)"}
      style={{ minWidth: pt(52), minHeight: pt(40), padding: `0 ${pt(18)}`, display: "grid", placeItems: "center" }}
    >
      {children}
    </SlantBox>
  );
}

function LiveMark({ blink = false }: { blink?: boolean }) {
  return (
    <span
      className={blink ? "mock-blink" : undefined}
      style={{ display: "inline-block", width: pt(12), height: pt(9), background: SIGNAL, clipPath: slant(3), flexShrink: 0 }}
    />
  );
}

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

/** Today's run, played at 8x so the numbers move: 5:48 / km from 6.42 km. */
function useRun(live: boolean) {
  const t = useTicker(live);
  const km = Math.min(6.42 + (t * 8) / 348, 9.99);
  const now = Math.floor(Date.now() / 1000);
  return {
    km,
    elapsed: 37 * 60 + 14 + t * 8,
    left: live ? clock(nextClose(now) - now) : "05:12:44",
  };
}

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ---- device ----------------------------------------------------------------------------------

function StatusBar({ color }: { color: string }) {
  return (
    <div className="iphone-status" style={{ color }}>
      <span>9:41</span>
      <span />
      <span>
        <svg viewBox="0 0 18 12" style={{ width: pt(18) }} fill="currentColor">
          <rect x="0" y="7.5" width="3" height="4.5" rx="0.8" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="0.8" />
          <rect x="10" y="3" width="3" height="9" rx="0.8" />
          <rect x="15" y="0.5" width="3" height="11.5" rx="0.8" />
        </svg>
        <svg viewBox="0 0 17 12" style={{ width: pt(17) }} fill="currentColor">
          <path d="M8.5 2.3c2.5 0 4.8 1 6.5 2.6L16.4 3.5C14.3 1.5 11.5.3 8.5.3S2.7 1.5.6 3.5L2 4.9c1.7-1.6 4-2.6 6.5-2.6Z" />
          <path d="M8.5 5.9c1.5 0 2.9.6 3.9 1.5l1.4-1.4c-1.4-1.3-3.3-2.1-5.3-2.1s-3.9.8-5.3 2.1l1.4 1.4c1-.9 2.4-1.5 3.9-1.5Z" />
          <path d="M8.5 9.4c.6 0 1.1.2 1.5.6L8.5 11.6 7 10c.4-.4.9-.6 1.5-.6Z" />
        </svg>
        <svg viewBox="0 0 27 13" style={{ width: pt(27) }}>
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.6" fill="none" stroke="currentColor" strokeOpacity="0.4" />
          <rect x="2" y="2" width="20" height="9" rx="2.2" fill="currentColor" />
          <path d="M25 4.5c.9.3 1.5 1.1 1.5 2s-.6 1.7-1.5 2Z" fill="currentColor" fillOpacity="0.4" />
        </svg>
      </span>
    </div>
  );
}

/**
 * An iPhone with Dynamic Island, status bar and home indicator around a screen.
 * `dark` marks screens that stay dark (the run screen); `statusBar={false}` hides it as the pool screen does.
 */
export function IPhone({
  children,
  dark = false,
  statusBar = true,
  style,
}: {
  children: ReactNode;
  dark?: boolean;
  statusBar?: boolean;
  style?: CSSProperties;
}) {
  return (
    <div className="iphone" aria-hidden="true" style={style}>
      <i className="iphone-key action" />
      <i className="iphone-key up" />
      <i className="iphone-key down" />
      <i className="iphone-key side" />
      <div className={dark ? "iphone-screen dark" : "iphone-screen"}>
        {children}
        {statusBar && <StatusBar color={dark ? "#fff" : "var(--ink)"} />}
        <div className="iphone-island" />
        <div className="iphone-home" />
      </div>
    </div>
  );
}

// ---- navigation ------------------------------------------------------------------------------

type Tab = "today" | "pools" | "run" | "wallet";

function TabIcon({ tab, filled }: { tab: Tab; filled: boolean }) {
  const common = {
    viewBox: "0 0 24 24",
    style: { width: pt(22), height: pt(22) },
    fill: filled ? "currentColor" : "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  switch (tab) {
    case "today":
      return (
        <svg {...common}>
          <path d="M13.5 2.5 4.5 13.5h6.5l-1 8 9-11h-6.5l1-8Z" />
        </svg>
      );
    case "pools":
      return (
        <svg {...common} fill="none">
          <path d="M12 3.5 3 8l9 4.5L21 8l-9-4.5Z" fill={filled ? "currentColor" : "none"} />
          <path d="m3 12 9 4.5 9-4.5M3 16l9 4.5 9-4.5" />
        </svg>
      );
    case "run":
      return (
        <svg {...common}>
          <path d="M7 4.5v15l12.5-7.5L7 4.5Z" />
        </svg>
      );
    case "wallet":
      return (
        <svg {...common}>
          <path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h12a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5v-9Z" />
          <path d="M3.5 9.5h17" stroke={filled ? "var(--tab-cut)" : "currentColor"} />
        </svg>
      );
  }
}

/** OATH's own tab bar: a slanted glass slab with an ink (or, over the run screen, orange) marker. */
function TabBar({ active, overDark = false }: { active: Tab; overDark?: boolean }) {
  const tabs: Tab[] = ["today", "pools", "run", "wallet"];
  return (
    <div style={{ position: "absolute", zIndex: 20, left: pt(14), right: pt(14), bottom: pt(36), height: pt(66) }}>
      <div
        style={{
          ...layer,
          zIndex: 0,
          top: pt(8),
          background: "#000",
          opacity: overDark ? 0.4 : 0.12,
          filter: `blur(${pt(14)})`,
        }}
      />
      <SlantBox
        inset={16}
        glass
        fill={overDark ? "rgba(14,14,14,0.45)" : "color-mix(in srgb, var(--paper) 62%, transparent)"}
        stroke={overDark ? "rgba(255,255,255,0.12)" : "color-mix(in srgb, var(--ink) 8%, transparent)"}
        strokeWidth={1}
        style={{ height: "100%", display: "flex", gap: pt(2), padding: pt(6) }}
      >
        {tabs.map((tab) => {
          const selected = tab === active;
          const color = overDark ? "#fff" : selected ? "var(--paper)" : "var(--ink)";
          return (
            <SlantBox
              key={tab}
              inset={10}
              glass={selected}
              fill={selected ? (overDark ? SIGNAL : "color-mix(in srgb, var(--ink) 92%, transparent)") : "transparent"}
              style={{
                flex: 1,
                display: "grid",
                placeContent: "center",
                justifyItems: "center",
                gap: pt(5),
                color,
                ["--tab-cut" as string]: overDark ? SIGNAL : "var(--ink)",
              }}
            >
              <TabIcon tab={tab} filled={selected} />
              {selected && (
                <M size={10} weight={500}>
                  {tab}
                </M>
              )}
            </SlantBox>
          );
        })}
      </SlantBox>
    </div>
  );
}

/** Scrolling content of a tab screen: under the status bar, 20 pt in from the sides. */
function TabPage({ gap = 18, background = "var(--paper)", children }: { gap?: number; background?: string; children: ReactNode }) {
  return (
    <div style={{ position: "absolute", inset: 0, background, padding: `${pt(59 + 20)} ${pt(20)} 0`, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", gap: pt(gap) }}>
      {children}
    </div>
  );
}

function Header({ title, size, right }: { title: string; size: number; right: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <D size={size}>{title}</D>
      {right}
    </div>
  );
}

const BalanceChip = () => (
  <GlassChip>
    <M size={14} weight={500}>
      {BALANCE} XLM
    </M>
  </GlassChip>
);

// ---- today -----------------------------------------------------------------------------------

/** Three running-track lanes: white laps done, grey to go, orange mark at the start line. */
function TrackProgress({ progress, animate }: { progress: number; animate: boolean }) {
  const W = 313;
  const H = 190;
  const lane = (k: number) => {
    const r = (H - 2 * k) / 2;
    return `M${k + r} ${k}H${W - k - r}A${r} ${r} 0 0 1 ${W - k - r} ${H - k}H${k + r}A${r} ${r} 0 0 1 ${k + r} ${k}`;
  };
  const p = Math.min(Math.max(progress, 0), 1) * 100;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
      {[0, 9, 18].map((k) => (
        <g key={k} fill="none" strokeWidth={4}>
          <path d={lane(k)} stroke="#3b3b3b" />
          <path
            className={animate ? "mock-track" : undefined}
            d={lane(k)}
            stroke="#fff"
            pathLength={100}
            strokeDasharray={`${p} 100`}
            style={{ transition: "stroke-dasharray 1s ease" }}
          />
        </g>
      ))}
      <rect x={H / 2 - 2.5} y={-6} width={5} height={30} fill={SIGNAL} />
    </svg>
  );
}

/** One cell per entrant, filled once they finished. */
function PulseGrid({ committed, finished, columns = 16, shown = 96 }: { committed: number; finished: number; columns?: number; shown?: number }) {
  const W = 353;
  const gap = 4;
  const cw = (W - gap * (columns - 1)) / columns;
  const count = Math.min(committed, shown);
  const rows = Math.ceil(count / columns);
  const H = rows * 9 + (rows - 1) * gap;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", display: "block" }}>
      {Array.from({ length: count }, (_, i) => {
        const x = (i % columns) * (cw + gap);
        const y = Math.floor(i / columns) * (9 + gap);
        const s = 0.6;
        return (
          <polygon
            key={i}
            points={`${x + 2.5 + s},${y + s} ${x + cw - s},${y + s} ${x + cw - 2.5 - s},${y + 9 - s} ${x + s},${y + 9 - s}`}
            fill={i < finished ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={1.2}
          />
        );
      })}
    </svg>
  );
}

/** The day's pool at a glance and what finishing pays if the day ended now. */
function PoolPulse() {
  const finishers = POOL.finished + 1;
  const missed = POOL.committed - finishers;
  const share = (missed * POOL.stake * (1 - config.feePercent / 100)) / finishers;
  return (
    <div style={{ display: "grid", gap: pt(14) }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div style={{ display: "grid", gap: pt(2) }}>
          <D size={40}>
            {POOL.finished}/{POOL.committed}
          </D>
          <M size={11} style={{ color: SECONDARY }}>
            Finished
          </M>
        </div>
        <div style={{ display: "grid", gap: pt(2), justifyItems: "end" }}>
          <D size={40} style={{ color: SIGNAL }}>
            +{share.toFixed(2)}
          </D>
          <M size={11} style={{ color: SECONDARY }}>
            If you finish
          </M>
        </div>
      </div>
      <PulseGrid committed={POOL.committed} finished={POOL.finished} />
      <M size={10} style={{ color: SECONDARY }}>
        +{POOL.committed - 96} more
      </M>
    </div>
  );
}

/** Today: the oath under way on a running track, the countdown, then the pool's pulse. */
export function TodayScreen({ live = false }: { live?: boolean }) {
  const run = useRun(live);
  return (
    <>
      <TabPage>
        <Header title="Oath" size={34} right={<BalanceChip />} />
        <div
          style={{
            background: "var(--slab)",
            color: "#fff",
            clipPath: slantBottom(24),
            padding: `${pt(20)} ${pt(20)} ${pt(44)}`,
            display: "grid",
            gap: pt(18),
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <M style={{ color: MUTED_DARK }}>{POOL.name}</M>
            <span style={{ display: "flex", alignItems: "center", gap: pt(6), color: SIGNAL }}>
              <LiveMark blink={live} />
              <M>Live</M>
            </span>
          </div>
          <div style={{ position: "relative", height: pt(190), display: "grid", placeItems: "center" }}>
            <TrackProgress progress={run.km / POOL.goal} animate={live} />
            <div style={{ position: "relative", display: "grid", justifyItems: "center", gap: pt(2) }}>
              <D size={72} style={tabular}>
                {run.km.toFixed(2)}
              </D>
              <M>km of {POOL.goal.toFixed(2)}</M>
            </div>
          </div>
          <div style={{ display: "grid", gap: pt(2) }}>
            <D size={40} style={tabular}>
              {run.left}
            </D>
            <M style={{ color: MUTED_DARK }}>Left · {POOL.stake} XLM at risk</M>
          </div>
          <SlantButton bg="#fff" fg="var(--night)">
            Resume run
          </SlantButton>
        </div>
        <PoolPulse />
      </TabPage>
      <TabBar active="today" />
    </>
  );
}

function UpNext() {
  const pools = [
    { badge: "5K", name: "Daily", stake: 20 },
    { badge: "21K", name: "Half Sunday", stake: 200, tomorrow: true },
    { badge: "10K", name: "Daily", stake: 50, tomorrow: true },
  ];
  return (
    <div style={{ display: "grid", gap: pt(10) }}>
      <M size={11} style={{ color: SECONDARY }}>
        Up next
      </M>
      <div style={{ display: "flex", gap: pt(10) }}>
        {pools.map((p) => (
          <div
            key={p.badge + p.name}
            style={{
              flex: `0 0 ${pt(140)}`,
              height: pt(140),
              padding: pt(14),
              display: "flex",
              flexDirection: "column",
              gap: pt(6),
              background: "var(--surface)",
              border: `${pt(2)} solid var(--ink)`,
            }}
          >
            <D size={38}>{p.badge}</D>
            <D size={18}>{p.name}</D>
            <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between" }}>
              <M size={11}>{p.stake} XLM</M>
              {p.tomorrow && (
                <M size={10} style={{ color: SECONDARY }}>
                  Tmrw
                </M>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Row({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: `${pt(6)} 0`,
        borderBottom: `${pt(1)} solid var(--line)`,
        fontWeight: bold ? 600 : 400,
      }}
    >
      <span>{label}</span>
      <span style={{ ...mono(14, 500), textTransform: "none", letterSpacing: 0 }}>{value}</span>
    </div>
  );
}

/** Today after settlement: "Oath kept." with the payout, then the next pools. */
export function SettledScreen({ share }: { share: number }) {
  const { stake, committed } = POOL;
  const finished = 97;
  return (
    <>
      <TabPage>
        <Header title="Oath" size={34} right={<BalanceChip />} />
        <div style={{ background: "var(--surface)", border: `${pt(2)} solid var(--ink)` }}>
          <div
            style={{
              position: "relative",
              overflow: "hidden",
              background: "var(--slab)",
              color: "#fff",
              clipPath: slantBottom(30),
              padding: `${pt(20)} ${pt(20)} ${pt(50)}`,
            }}
          >
            <Topo seed={3} opacity={0.14} />
            <div style={{ position: "relative", display: "grid", gap: pt(6) }}>
              <M>{POOL.name} · settled</M>
              <D size={48}>Oath kept.</D>
              <D size={76} style={{ color: SIGNAL, ...tabular }}>
                +{share.toFixed(2)}
              </D>
              <M>XLM on top of your {stake}</M>
            </div>
          </div>
          <div style={{ padding: pt(16), display: "grid", gap: pt(10) }}>
            <div style={{ display: "flex", gap: pt(14) }}>
              <M size={11}>■ {finished} finished</M>
              <M size={11}>□ {committed - finished} burned</M>
            </div>
            <Row label="Stake returned" value={`${stake.toFixed(2)} XLM`} />
            <Row label="Share of missed stakes" value={`+${share.toFixed(2)} XLM`} />
            <Row label="Paid to your wallet" value={`${(stake + share).toFixed(2)} XLM`} bold />
          </div>
        </div>
        <UpNext />
      </TabPage>
      <TabBar active="today" />
    </>
  );
}

// ---- pools -----------------------------------------------------------------------------------

function PoolCard({ badge, name, stake, goal, inPool = false, tomorrow = false }: { badge: string; name: string; stake: number; goal: string; inPool?: boolean; tomorrow?: boolean }) {
  return (
    <div style={{ display: "flex", height: pt(112), border: `${pt(2)} solid var(--ink)`, background: "var(--surface)" }}>
      <div
        style={{
          flex: `0 0 ${pt(140)}`,
          padding: pt(14),
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          gap: pt(4),
          background: inPool ? SIGNAL : "var(--ink)",
          color: inPool ? "#fff" : "var(--paper)",
          clipPath: `polygon(0 0, 100% 0, calc(100% - ${pt(30)}) 100%, 0 100%)`,
        }}
      >
        <D size={56}>{badge}</D>
        <M size={11}>{goal}</M>
      </div>
      <div style={{ flex: 1, padding: pt(14), display: "grid", alignContent: "start", justifyItems: "start", gap: pt(8) }}>
        <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: pt(6) }}>
          <D size={26}>{name}</D>
          <M size={13} weight={500}>
            {stake} XLM
          </M>
        </div>
        {tomorrow && (
          <M size={11} style={{ color: SECONDARY }}>
            Tomorrow
          </M>
        )}
        {inPool && (
          <M size={11} style={{ color: "var(--paper)", background: "var(--ink)", padding: `${pt(6)} ${pt(12)}`, clipPath: slant(6) }}>
            You're in
          </M>
        )}
      </div>
    </div>
  );
}

/** Today's pools: a badge slab per pool, orange where you're in. */
export function PoolsScreen() {
  return (
    <>
      <TabPage gap={14} background="var(--surface)">
        <D size={54}>Today's pools</D>
        <PoolCard badge="10K" name="10K Daily" stake={50} goal="10.00 km" inPool />
        <PoolCard badge="5K" name="5K Daily" stake={20} goal="5.00 km" />
        <PoolCard badge="21K" name="Half Sunday" stake={200} goal="21.10 km" tomorrow />
        <PoolCard badge="5K" name="5K Daily" stake={20} goal="5.00 km" tomorrow />
        <PoolCard badge="10K" name="10K Daily" stake={50} goal="10.00 km" tomorrow />
      </TabPage>
      <TabBar active="pools" />
    </>
  );
}

/** Thin diagonal lines, like the burn side of the outcome cards. */
const hatch = `repeating-linear-gradient(125deg, color-mix(in srgb, var(--ink) 14%, transparent) 0 ${pt(1)}, transparent ${pt(1)} ${pt(7.4)})`;

function OutcomeCard({ label, title, text, dark }: { label: string; title: ReactNode; text: string; dark: boolean }) {
  return (
    <div
      style={{
        minHeight: pt(168),
        padding: pt(14),
        display: "flex",
        flexDirection: "column",
        gap: pt(10),
        color: dark ? "var(--paper)" : "var(--ink)",
        background: dark ? "var(--ink)" : `${hatch}, var(--surface)`,
        border: dark ? undefined : `${pt(2)} solid var(--ink)`,
      }}
    >
      <M size={10}>{label}</M>
      <D size={38}>{title}</D>
      <div style={{ marginTop: "auto", fontSize: pt(15), fontWeight: 600, lineHeight: 1.35 }}>{text}</div>
    </div>
  );
}

/** A pool before committing: full-bleed header, the two outcomes, and the commit bar. */
export function CommitScreen() {
  return (
    <div style={{ position: "absolute", inset: 0, background: "var(--surface)" }}>
      <div
        style={{
          position: "relative",
          overflow: "hidden",
          background: "var(--slab)",
          color: "#fff",
          clipPath: slantBottom(50),
          padding: `${pt(74)} ${pt(24)} ${pt(60)}`,
        }}
      >
        <Topo seed={2} opacity={0.14} />
        <div style={{ position: "relative", display: "grid", gap: pt(12) }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <GlassChip dark>
              <svg viewBox="0 0 12 20" style={{ width: pt(10), color: "#fff" }} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 2 2 10l8 8" />
              </svg>
            </GlassChip>
            <M>Closes 23:59</M>
          </div>
          <D size={70} style={{ marginTop: pt(8) }}>
            5K
            <br />
            Daily
          </D>
          <M>342 in · pot 6,840 XLM</M>
        </div>
      </div>
      <div style={{ padding: pt(24), display: "grid", gap: pt(16) }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ display: "grid", gap: pt(2) }}>
            <M size={11}>Your stake</M>
            <D size={54}>20 XLM</D>
          </div>
          <div style={{ display: "grid", gap: pt(2), justifyItems: "end" }}>
            <M size={11}>Balance</M>
            <M weight={500}>{BALANCE} XLM</M>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: pt(10) }}>
          <OutcomeCard
            label="5.00 km"
            title={
              <>
                Stake
                <br />
                back
              </>
            }
            text="Plus a share of missed stakes."
            dark
          />
          <OutcomeCard
            label="Miss 23:59"
            title={
              <>
                Stake
                <br />
                burns
              </>
            }
            text="Split between everyone who finished."
            dark={false}
          />
        </div>
        <M size={10} style={{ color: SECONDARY }}>
          Verified by this phone · fee {config.feePercent}%
        </M>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: `${pt(14)} ${pt(24)} ${pt(38)}`,
          display: "grid",
          gap: pt(10),
          justifyItems: "center",
          background: "linear-gradient(transparent, var(--surface) 30%)",
        }}
      >
        <div style={{ width: "100%" }}>
          <SlantButton bg="var(--ink)" fg="var(--paper)">
            Commit 20 XLM
          </SlantButton>
        </div>
        <M size={10} style={{ color: SECONDARY }}>
          Locked until settlement · no way out
        </M>
      </div>
    </div>
  );
}

// ---- run -------------------------------------------------------------------------------------

/** A dark, muted map with the route so far and the runner pinging at its end. */
function RunMap({ live }: { live: boolean }) {
  const route = "36,318 112,298 146,238 150,176 238,160 300,140";
  return (
    <svg viewBox="0 0 393 359" preserveAspectRatio="xMidYMid slice" style={{ display: "block", width: "100%", height: "100%" }}>
      <rect width="393" height="359" fill="#1c1c1e" />
      <path d="M236 236 340 220 366 300 262 318Z" fill="#1d2a21" />
      <path d="M-10 332C80 314 140 354 222 346S352 320 410 332V380H-10Z" fill="#16212c" />
      <g stroke="#29292c" strokeWidth="5" transform="rotate(-12 196 180)">
        {Array.from({ length: 14 }, (_, i) => (
          <line key={`v${i}`} x1={-120 + i * 46} y1={-120} x2={-120 + i * 46} y2={480} />
        ))}
        {Array.from({ length: 16 }, (_, i) => (
          <line key={`h${i}`} x1={-120} y1={-120 + i * 40} x2={520} y2={-120 + i * 40} />
        ))}
      </g>
      <g fill="none" stroke="#38383c" strokeWidth="10">
        <path d="M-20 214C120 194 240 226 420 168" />
        <path d="M152-20C162 120 128 240 170 380" />
      </g>
      <polyline
        className={live ? "mock-draw" : undefined}
        pathLength={100}
        points={route}
        fill="none"
        stroke="#fff"
        strokeWidth={4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={300} cy={140} r={8} fill={SIGNAL} opacity={0.35} className={live ? "mock-ping" : undefined} />
      <circle cx={300} cy={140} r={8} fill={SIGNAL} />
    </svg>
  );
}

/** Pace per km, faster higher, the latest split in orange. */
function PaceChart({ live }: { live: boolean }) {
  const paces = [358, 351, 344, 349, 340, 336];
  const [lo, hi] = [330, 362];
  const W = 353;
  const H = 72;
  const x = (i: number) => 12 + (i * (W - 24)) / (paces.length - 1);
  const y = (p: number) => 6 + ((p - lo) / (hi - lo)) * (H - 12);
  return (
    <svg viewBox={`0 0 ${W} 90`} style={{ width: "100%", display: "block", overflow: "visible" }}>
      {paces.map((_, i) => (
        <line key={i} x1={x(i)} x2={x(i)} y1={0} y2={H} stroke="#fff" strokeOpacity={0.12} strokeDasharray="2 3" />
      ))}
      <line x1={0} x2={W} y1={H} y2={H} stroke="#fff" strokeOpacity={0.25} />
      <polyline
        className={live ? "mock-draw" : undefined}
        pathLength={100}
        points={paces.map((p, i) => `${x(i)},${y(p)}`).join(" ")}
        fill="none"
        stroke="#fff"
        strokeWidth={2}
      />
      {paces.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p)} r={4} fill={i === paces.length - 1 ? SIGNAL : "#fff"} />
      ))}
      {paces.map((_, i) => (
        <text key={i} x={x(i)} y={86} textAnchor="middle" fill={MUTED_DARK} style={{ font: "10px var(--mono)" }}>
          {i + 1}
        </text>
      ))}
    </svg>
  );
}

function MapChip({ children }: { children: ReactNode }) {
  return (
    <SlantBox
      inset={8}
      glass
      fill="rgba(14,14,14,0.45)"
      style={{ padding: `${pt(9)} ${pt(14)}`, display: "flex", alignItems: "center", gap: pt(6) }}
    >
      {children}
    </SlantBox>
  );
}

/** The run: a full-bleed map, the distance, pace and the glass controls over the tab bar. `live` makes it tick. */
export function RunScreen({ live = false }: { live?: boolean }) {
  const run = useRun(live);
  return (
    <>
      <div style={{ position: "absolute", inset: 0, display: "grid", alignContent: "start", gap: pt(16) }}>
        <div style={{ position: "relative", height: pt(359), clipPath: slantBottom(28) }}>
          <RunMap live={live} />
          <div style={{ position: "absolute", top: pt(67), left: pt(16), right: pt(16), display: "flex", justifyContent: "space-between" }}>
            <MapChip>
              <LiveMark blink={live} />
              <M>{POOL.name} · Recording</M>
            </MapChip>
            <MapChip>
              <M>GPS locked</M>
            </MapChip>
          </div>
        </div>
        <div style={{ padding: `0 ${pt(20)}`, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <D size={110} style={tabular}>
            {run.km.toFixed(2)}
          </D>
          <M style={{ textAlign: "right", paddingBottom: pt(10) }}>
            km
            <br />
            of {POOL.goal.toFixed(2)}
          </M>
        </div>
        <div style={{ padding: `0 ${pt(20)}`, display: "grid", gap: pt(6) }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: MUTED_DARK }}>
            <M>Pace per km</M>
            <M>min / km</M>
          </div>
          <PaceChart live={live} />
        </div>
        <div style={{ padding: `0 ${pt(20)}`, display: "grid", gridTemplateColumns: "1fr 1fr" }}>
          {[
            [minutes(run.elapsed), "Time"],
            [(POOL.goal - run.km).toFixed(2), "Km to go"],
          ].map(([value, label]) => (
            <div key={label} style={{ display: "grid", gap: pt(2) }}>
              <D size={38} style={tabular}>
                {value}
              </D>
              <M size={11} style={{ color: MUTED_DARK }}>
                {label}
              </M>
            </div>
          ))}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          zIndex: 10,
          left: pt(16),
          right: pt(16),
          bottom: pt(34 + 70 + 8),
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: pt(12),
        }}
      >
        <SlantButton bg="#fff" fg="var(--night)">
          Pause
        </SlantButton>
        <SlantButton bg={SIGNAL} fg="#fff">
          Finish
        </SlantButton>
      </div>
      <TabBar active="run" overDark />
    </>
  );
}

// ---- wallet ----------------------------------------------------------------------------------

const ACTIVITY = [
  { kind: "staked", title: "Staked", detail: "10K Daily · Dec 16, 7:42 AM", amount: "−50.00" },
  { kind: "payout", title: "Payout", detail: "10K Daily · Dec 16, 12:00 AM", amount: "+64.38" },
  { kind: "staked", title: "Staked", detail: "10K Daily · Dec 15, 6:58 AM", amount: "−50.00" },
  { kind: "burned", title: "Burned", detail: "5K Daily · Dec 14, 12:00 AM", amount: "Lost" },
  { kind: "staked", title: "Staked", detail: "5K Daily · Dec 13, 8:15 PM", amount: "−20.00" },
] as const;

function ActivityIcon({ kind }: { kind: (typeof ACTIVITY)[number]["kind"] }) {
  const props = { viewBox: "0 0 16 16", style: { width: pt(15), height: pt(15) } };
  switch (kind) {
    case "payout":
      return (
        <svg {...props} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 8.5 3.2 3L13 4.5" />
        </svg>
      );
    case "staked":
      return (
        <svg {...props} fill="currentColor">
          <path d="M5 7V5a3 3 0 0 1 6 0v2h.5A1.5 1.5 0 0 1 13 8.5v5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13.5v-5A1.5 1.5 0 0 1 4.5 7H5Zm1.6 0h2.8V5a1.4 1.4 0 0 0-2.8 0v2Z" />
        </svg>
      );
    case "burned":
      return (
        <svg {...props} fill="currentColor">
          <path d="M8 1c.4 2.6 4.5 4.6 4.5 8.5A4.5 4.5 0 0 1 8 14a4.5 4.5 0 0 1-4.5-4.5c0-1.9 1-3.2 2-4 .1 1.3.7 2.3 1.6 2.6C6.6 5.6 7.4 3 8 1Z" />
        </svg>
      );
  }
}

/** The wallet: balance on the dark card, what is riding, won and burned, then the activity. */
export function WalletScreen() {
  return (
    <>
      <TabPage gap={22}>
        <Header
          title="Wallet"
          size={54}
          right={
            <GlassChip>
              <svg viewBox="0 0 20 4" style={{ width: pt(18) }} fill="var(--ink)">
                <circle cx="2" cy="2" r="2" />
                <circle cx="10" cy="2" r="2" />
                <circle cx="18" cy="2" r="2" />
              </svg>
            </GlassChip>
          }
        />
        <div
          style={{
            position: "relative",
            overflow: "hidden",
            background: "var(--slab)",
            color: "#fff",
            clipPath: slantBottom(18),
            padding: `${pt(20)} ${pt(20)} ${pt(34)}`,
          }}
        >
          <Topo seed={7} opacity={0.1} />
          <div style={{ position: "relative", display: "grid", gap: pt(16) }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <M size={11} style={{ color: MUTED_DARK }}>
                Balance
              </M>
              <M size={10} style={{ background: SIGNAL, padding: `${pt(4)} ${pt(10)}`, clipPath: slant(4) }}>
                Testnet
              </M>
            </div>
            <div>
              <D size={56}>{BALANCE}</D>
              <M style={{ color: MUTED_DARK }}>XLM</M>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: pt(8) }}>
              <M size={13}>GBX4QF…T7MOAK</M>
              <svg viewBox="0 0 14 14" style={{ width: pt(12) }} fill="none" stroke="currentColor" strokeWidth={1.8}>
                <rect x="4.5" y="4.5" width="8" height="8" rx="1.5" />
                <path d="M9.5 2.5v-.2A1.3 1.3 0 0 0 8.2 1H2.3A1.3 1.3 0 0 0 1 2.3v5.9a1.3 1.3 0 0 0 1.3 1.3h.2" />
              </svg>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: pt(10) }}>
              <SlantButton bg="#fff" fg="var(--night)" height={48}>
                Get XLM
              </SlantButton>
              <SlantButton bg="#333" fg="#fff" height={48}>
                Link web
              </SlantButton>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", padding: `${pt(14)} 0`, background: "var(--surface)", border: `${pt(2)} solid var(--ink)` }}>
          {[
            ["50", "In play", "var(--ink)"],
            ["+14.38", "Won", SIGNAL],
            ["−20", "Burned", "var(--ink)"],
          ].map(([value, label, color], i) => (
            <div key={label} style={{ flex: 1, display: "flex", alignItems: "center" }}>
              {i > 0 && <span style={{ width: pt(1), height: pt(40), background: "var(--line)" }} />}
              <div style={{ flex: 1, display: "grid", justifyItems: "center", gap: pt(4) }}>
                <D size={26} style={{ color }}>
                  {value}
                </D>
                <M size={10} style={{ color: SECONDARY }}>
                  {label}
                </M>
              </div>
            </div>
          ))}
        </div>
        <div>
          <D size={30} style={{ marginBottom: pt(8) }}>
            Activity
          </D>
          {ACTIVITY.map((item) => {
            const payout = item.kind === "payout";
            return (
              <div
                key={item.detail}
                style={{ display: "flex", alignItems: "center", gap: pt(14), padding: `${pt(12)} 0`, borderBottom: `${pt(1)} solid var(--line)` }}
              >
                <span
                  style={{
                    width: pt(40),
                    height: pt(36),
                    flexShrink: 0,
                    display: "grid",
                    placeItems: "center",
                    clipPath: slant(7),
                    background: payout ? SIGNAL : "var(--paper-2)",
                    color: payout ? "#fff" : item.kind === "burned" ? SIGNAL : "var(--ink)",
                  }}
                >
                  <ActivityIcon kind={item.kind} />
                </span>
                <div style={{ flex: 1, display: "grid", gap: pt(2) }}>
                  <div style={{ fontSize: pt(15), fontWeight: 600 }}>{item.title}</div>
                  <M size={10} style={{ color: SECONDARY }}>
                    {item.detail}
                  </M>
                </div>
                <span style={{ ...mono(14, 500), letterSpacing: 0, color: payout ? SIGNAL : "var(--ink)" }}>{item.amount}</span>
              </div>
            );
          })}
        </div>
      </TabPage>
      <TabBar active="wallet" />
    </>
  );
}

import type { CSSProperties, ReactNode } from "react";
import { useCountUp, useInView } from "../lib/motion";

// Diagram space. Labels sit in the side gutters; the flow runs between the two stake columns.
const W = 1200;
const H = 400;
const TOP = 40;
const SPAN = 300;
const NODE = 44;
const LEFT = 220;
const POT = 560;
const RIGHT = W - 240 - NODE;
const FEE_END = 820;

// Every column leans the same way, like the brand's buttons stood on end: an edge sits SLANT px
// further right for each px it rises. Bands meet a column along that leaning edge, so they close
// flush against it.
const SLANT = 0.03;
const lean = (x: number, y: number) => x + (H - y) * SLANT;

/** A band from column edge x1 (a1..b1) to column edge x2 (a2..b2). */
function ribbon(x1: number, a1: number, b1: number, x2: number, a2: number, b2: number) {
  const m = (x1 + x2) / 2;
  return (
    `M${lean(x1, a1)} ${a1}C${m} ${a1} ${m} ${a2} ${lean(x2, a2)} ${a2}` +
    `L${lean(x2, b2)} ${b2}C${m} ${b2} ${m} ${b1} ${lean(x1, b1)} ${b1}Z`
  );
}

/** The centre line of a band, for the coins that run along it. */
function spine(x1: number, y1: number, x2: number, y2: number) {
  const m = (x1 + x2) / 2;
  return `M${lean(x1, y1)} ${y1}C${m} ${y1} ${m} ${y2} ${lean(x2, y2)} ${y2}`;
}

/** A column segment from y1 to y2. */
function column(x: number, y1: number, y2: number) {
  return `${lean(x, y1)},${y1} ${lean(x + NODE, y1)},${y1} ${lean(x + NODE, y2)},${y2} ${lean(x, y2)},${y2}`;
}

const at = (x: number, y: number) => ({ "--x": `${(x / W) * 100}%`, "--y": `${(y / H) * 100}%` }) as CSSProperties;

function Label({ x, y, className = "", children }: { x: number; y: number; className?: string; children: ReactNode }) {
  return (
    <div className={`flow-label ${className}`} style={at(x, y)}>
      {children}
    </div>
  );
}

/**
 * Where the stakes of one pool go: finishers keep theirs, missed stakes pool up, the fee comes
 * off, and the rest runs back to the finishers as their share.
 */
export function SplitFlow({
  committed,
  finished,
  stake,
  feePercent,
}: {
  committed: number;
  finished: number;
  stake: number;
  feePercent: number;
}) {
  const burned = committed - finished;
  const missed = burned * stake;
  const fee = (missed * feePercent) / 100;
  const pot = missed - fee;
  const share = Math.floor((pot / finished) * 100) / 100;

  const [ref, seen] = useInView<HTMLDivElement>(0.35);
  const nCommitted = useCountUp(committed, seen);
  const nFinished = useCountUp(finished, seen);
  const nBurned = useCountUp(burned, seen);
  const nMissed = useCountUp(missed, seen, 1600);
  const nShare = useCountUp(share, seen, 2000, 2);

  // Heights are to scale: one unit per entrant.
  const u = SPAN / committed;
  const hFinished = finished * u;
  const hBurned = burned * u;
  const hFee = (hBurned * feePercent) / 100;
  const hPay = hBurned - hFee;

  const left = { top: TOP, mid: TOP + hFinished, bottom: TOP + SPAN };
  const potTop = 262;
  const potBottom = potTop + hBurned;
  const right = { top: TOP, mid: TOP + hPay, bottom: TOP + hPay + hFinished };
  const feeY = H - 24;

  return (
    <div ref={ref} className={seen ? "flow in" : "flow"}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${finished} of ${committed} finished. ${burned} missed stakes, ${missed} XLM, pay ${share} XLM to each finisher after the ${feePercent}% fee.`}>
        <defs>
          <linearGradient id="flow-burn" x1="0" x2="1">
            <stop offset="0" stopColor="var(--signal)" stopOpacity="0.85" />
            <stop offset="1" stopColor="var(--signal)" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id="flow-pay" x1="0" x2="1">
            <stop offset="0" stopColor="var(--signal)" stopOpacity="0.55" />
            <stop offset="1" stopColor="var(--signal)" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="flow-fee" x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path className="ribbon r1" d={ribbon(LEFT + NODE, left.top, left.mid - 2, RIGHT, right.mid + 2, right.bottom)} fill="#fff" fillOpacity="0.1" />
        <path className="ribbon r2" d={ribbon(LEFT + NODE, left.mid + 2, left.bottom, POT, potTop, potBottom)} fill="url(#flow-burn)" />
        <path className="ribbon r3" d={ribbon(POT + NODE, potTop, potTop + hPay, RIGHT, right.top, right.mid - 2)} fill="url(#flow-pay)" />
        <path className="ribbon r3" d={ribbon(POT + NODE, potBottom - hFee, potBottom, FEE_END, feeY - hFee, feeY)} fill="url(#flow-fee)" />

        <g className="coins">
          <path pathLength={100} d={spine(LEFT + NODE, (left.mid + left.bottom) / 2, POT, (potTop + potBottom) / 2)} />
          <path pathLength={100} d={spine(POT + NODE, potTop + hPay / 2, RIGHT, right.top + hPay / 2)} />
        </g>

        <g className="columns">
          <polygon points={column(LEFT, left.top, left.mid - 2)} fill="#fff" />
          <polygon points={column(LEFT, left.mid + 2, left.bottom)} fill="var(--signal)" />
          <polygon className="pot" points={column(POT, potTop, potBottom)} fill="var(--signal)" />
          <polygon points={column(RIGHT, right.top, right.mid - 2)} fill="var(--signal)" />
          <polygon points={column(RIGHT, right.mid + 2, right.bottom)} fill="#fff" />
        </g>
      </svg>

      <div className="flow-labels">
        <Label x={lean(LEFT, left.top) - 18} y={left.top} className="end">
          <div className="display">{nCommitted}</div>
          <div className="mono muted">Committed</div>
        </Label>
        <Label x={lean(LEFT, left.bottom) - 18} y={left.bottom} className="end below">
          <div className="display signal">{nBurned}</div>
          <div className="mono muted">Missed 23:59</div>
        </Label>
        <Label x={lean(POT + NODE / 2, potTop)} y={potTop - 14} className="center above">
          <div className="display">{Number(nMissed).toLocaleString("en-US")} XLM</div>
          <div className="mono muted">Missed stakes</div>
        </Label>
        <Label x={FEE_END + 12} y={feeY} className="below fee">
          <div className="mono muted">
            {feePercent}% fee · {fee.toLocaleString("en-US")} XLM
          </div>
        </Label>
        <Label x={lean(RIGHT + NODE, right.top) + 18} y={right.top}>
          <div className="display signal big">+{nShare}</div>
          <div className="mono muted">XLM per finisher</div>
        </Label>
        <Label x={lean(RIGHT + NODE, right.bottom) + 18} y={right.bottom} className="below">
          <div className="display">{nFinished}</div>
          <div className="mono muted">Finished · stake back</div>
        </Label>
      </div>
    </div>
  );
}

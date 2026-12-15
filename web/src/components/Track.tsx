import type { ReactNode } from "react";

const W = 460;
const H = 240;
const L = 200;
const LANES = [86, 98, 110];

function point(progress: number, r: number) {
  const cx = W / 2;
  const cy = H / 2;
  const perimeter = 2 * L + 2 * Math.PI * r;
  let s = Math.min(Math.max(progress, 0), 0.9999) * perimeter;
  if (s < L) return { x: cx - L / 2 + s, y: cy - r };
  s -= L;
  if (s < Math.PI * r) {
    const t = s / r;
    return { x: cx + L / 2 + r * Math.sin(t), y: cy - r * Math.cos(t) };
  }
  s -= Math.PI * r;
  if (s < L) return { x: cx + L / 2 - s, y: cy + r };
  s -= L;
  const t = s / r;
  return { x: cx - L / 2 - r * Math.sin(t), y: cy + r * Math.cos(t) };
}

const lane = (r: number) =>
  `M${W / 2 - L / 2} ${H / 2 - r} h${L} a${r} ${r} 0 0 1 0 ${2 * r} h${-L} a${r} ${r} 0 0 1 0 ${-2 * r}`;

/** Running-track progress ring: white laps done, grey to go, orange marker at the runner. */
export function Track({ progress, children }: { progress: number; children?: ReactNode }) {
  const p = Math.min(Math.max(progress, 0), 1);
  const dot = point(p, LANES[1]!);
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${Math.round(p * 100)}% of goal`}>
        {LANES.map((r) => (
          <g key={r}>
            <path d={lane(r)} fill="none" stroke="#3a3a3a" strokeWidth={5} />
            <path
              d={lane(r)}
              fill="none"
              stroke="#fff"
              strokeWidth={5}
              pathLength={100}
              strokeDasharray={`${p * 100} 100`}
            />
          </g>
        ))}
        <rect x={W / 2 - L / 2 - 3} y={H / 2 - LANES[2]! - 6} width={6} height={LANES[2]! - LANES[0]! + 12} fill="var(--signal)" />
        <circle cx={dot.x} cy={dot.y} r={11} fill="var(--signal)" stroke="var(--slab)" strokeWidth={3} />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          textAlign: "center",
        }}
      >
        <div>{children}</div>
      </div>
    </div>
  );
}

import { useMemo } from "react";

/** Contour-line background, drawn deterministically so it is stable between renders. */
export function Topo({ seed = 1, opacity = 0.13 }: { seed?: number; opacity?: number }) {
  const paths = useMemo(() => contours(seed), [seed]);
  return (
    <svg className="topo" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="currentColor" strokeOpacity={opacity} strokeWidth={1.2} />
      ))}
    </svg>
  );
}

function contours(seed: number): string[] {
  const centers = [
    { x: 880 + seed * 20, y: 330, rings: 16 },
    { x: 160, y: 700 - seed * 15, rings: 12 },
  ];
  const out: string[] = [];
  for (const c of centers) {
    for (let k = 1; k <= c.rings; k++) {
      const r = k * 42;
      const pts: string[] = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        const rr = r * (1 + 0.16 * Math.sin(3 * a + seed + k * 0.35) + 0.07 * Math.sin(5 * a + k * 0.8 + seed * 2));
        pts.push(`${(c.x + rr * Math.cos(a) * 1.35).toFixed(1)} ${(c.y + rr * Math.sin(a)).toFixed(1)}`);
      }
      out.push(`M${pts.join("L")}Z`);
    }
  }
  return out;
}

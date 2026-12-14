import type React from "react";

/** One cell per participant: solid for finishers, outlined for burned stakes. */
export function SplitGrid({
  finished,
  burned,
  columns = 32,
  color = "#fff",
  burnColor = "var(--signal)",
  animate = false,
}: {
  finished: number;
  burned: number;
  columns?: number;
  color?: string;
  burnColor?: string;
  /** Cells drop in one after another once the grid gets the `in` class. */
  animate?: boolean;
}) {
  const cells = [...Array<boolean>(finished).fill(true), ...Array<boolean>(burned).fill(false)];
  return (
    <div
      role="img"
      aria-label={`${finished} finished, ${burned} burned`}
      className={animate ? "split-grid" : undefined}
      style={{ display: "grid", gridTemplateColumns: `repeat(var(--cols, ${columns}), 1fr)`, gap: 4 }}
    >
      {cells.map((done, i) => (
        <span key={i} className={animate ? "cell" : undefined} style={animate ? ({ "--i": i } as React.CSSProperties) : undefined}>
          <Cell solid={done} color={done ? color : burnColor} />
        </span>
      ))}
    </div>
  );
}

export function Cell({ solid, color, height = 11 }: { solid: boolean; color: string; height?: number }) {
  return (
    <svg viewBox="0 0 20 10" preserveAspectRatio="none" style={{ width: "100%", height, display: "block" }} aria-hidden="true">
      <polygon
        points="3,0.75 19.25,0.75 17,9.25 0.75,9.25"
        fill={solid ? color : "none"}
        stroke={color}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

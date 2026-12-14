import { useState } from "react";
import { PageHead, PoolsTable, useAccount, useLive, usePools } from "./shared";

const FILTERS = [
  ["all", "All"],
  ["run", "Run"],
  ["walk", "Walk"],
  ["steps", "Steps"],
] as const;

export function Pools() {
  const pools = usePools();
  const account = useAccount();
  const live = useLive();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");

  const list = (pools.data ?? []).filter(
    (p) => filter === "all" || p.kind === filter || (p.kind === "run_walk" && filter !== "steps"),
  );

  return (
    <>
      <PageHead title="Today's pools" />
      <div className="filters" role="group" aria-label="Filter pools">
        {FILTERS.map(([key, label]) => (
          <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      {pools.error && <p className="notice error">Could not load pools. Retrying…</p>}
      <PoolsTable pools={list} entries={account.data?.entries ?? []} live={live.data} title="Pools" />
    </>
  );
}

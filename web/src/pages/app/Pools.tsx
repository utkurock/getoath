import { PageHead, PoolsTable, useAccount, useLive, usePools } from "./shared";

export function Pools() {
  const pools = usePools();
  const account = useAccount();
  const live = useLive();

  return (
    <>
      <PageHead title="Today's pools" />
      {pools.error && <p className="notice error">Could not load pools. Retrying…</p>}
      <PoolsTable pools={pools.data ?? []} entries={account.data?.entries ?? []} live={live.data} title="Pools" />
    </>
  );
}

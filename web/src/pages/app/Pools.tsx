import { AssetHead, PageHead, PoolCard, byAsset, openPools, useAccount, useLive, usePools } from "./shared";

export function Pools() {
  const pools = usePools();
  const account = useAccount();
  const entries = account.data?.entries ?? [];
  const live = useLive(entries);
  const open = openPools(pools.data ?? []);

  return (
    <>
      <PageHead title="Today's pools" />
      {pools.error && <p className="notice error">Could not load pools. Retrying…</p>}
      {pools.data && open.length === 0 && <p className="muted">No open pools. New pools open every day.</p>}
      {byAsset(open).map(({ asset, pools: group }) => (
        <section key={asset} className="asset-group" aria-label={`${asset} pools`}>
          <AssetHead asset={asset} pools={group} />
          <div className="pool-cards">
            {group.map((pool) => (
              <PoolCard key={pool.id} pool={pool} entry={entries.find((e) => e.poolId === pool.id)} live={live.data} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

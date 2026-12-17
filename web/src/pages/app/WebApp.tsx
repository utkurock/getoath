import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router";
import { WalletProvider } from "../../lib/wallet";
import { History } from "./History";
import { AppLayout } from "./Layout";
import { LinkPhone } from "./LinkPhone";
import { PoolDetail } from "./PoolDetail";
import { Pools } from "./Pools";
import { Today } from "./Today";
import { Wallet } from "./Wallet";

// The sample account carries the map library; it loads only when opened.
const Demo = lazy(() => import("../demo/Demo"));

/** The wallet-backed web app, loaded separately from the landing page. */
export default function WebApp() {
  return (
    <WalletProvider>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Today />} />
          <Route path="pools" element={<Pools />} />
          <Route path="pools/:id" element={<PoolDetail />} />
          <Route path="history" element={<History />} />
          <Route path="wallet" element={<Wallet />} />
          <Route path="link" element={<LinkPhone />} />
          <Route
            path="demo"
            element={
              <Suspense fallback={<p className="mono muted">Loading…</p>}>
                <Demo />
              </Suspense>
            }
          />
        </Route>
      </Routes>
    </WalletProvider>
  );
}

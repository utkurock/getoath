import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router";
import { WalletProvider, useWallet } from "../../lib/wallet";
import { Faucet } from "./Faucet";
import { History } from "./History";
import { AppLayout } from "./Layout";
import { LinkPhone } from "./LinkPhone";
import { OathDetail } from "./OathDetail";
import { PoolDetail } from "./PoolDetail";
import { Pools } from "./Pools";
import { Today } from "./Today";
import { Wallet } from "./Wallet";

/** The wallet-backed web app, loaded separately from the landing page. */
export default function WebApp() {
  return (
    <WalletProvider>
      <Routes>
        <Route path="demo" element={<EnterDemo />} />
        <Route element={<AppLayout />}>
          <Route index element={<Today />} />
          <Route path="pools" element={<Pools />} />
          <Route path="pools/:id" element={<PoolDetail />} />
          <Route path="history" element={<History />} />
          <Route path="history/:id" element={<OathDetail />} />
          <Route path="wallet" element={<Wallet />} />
          <Route path="link" element={<LinkPhone />} />
          <Route path="faucet" element={<Faucet />} />
        </Route>
      </Routes>
    </WalletProvider>
  );
}

/** /app/demo: opens the app as the testnet demo account, so it can be shared as a link. */
function EnterDemo() {
  const { enterDemo } = useWallet();
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    // Without a demo account on the server this lands on the usual connect page.
    enterDemo()
      .catch(() => undefined)
      .finally(() => setEntering(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!entering) return <Navigate to="/app" replace />;
  return <div className="mono" style={{ padding: 32 }}>Opening the demo account…</div>;
}

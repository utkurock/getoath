import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { demoHistory, demoNet } from "./demo";
import { type Balances, balances as loadBalances, connectWallet, disconnectWallet } from "./stellar";

interface WalletState {
  address: string | null;
  /** XLM and USDC, or null before the account is funded. */
  balances: Balances | null;
  session: string | null;
  /** Signed in as the testnet demo account: nothing to sign; the API commits it for visitors. */
  demo: boolean;
  /** Connects the wallet picked from listWallets(). */
  connect: (walletId: string) => Promise<void>;
  /** Opens the app as the demo account. */
  enterDemo: () => Promise<void>;
  disconnect: () => void;
  refreshBalance: () => Promise<void>;
  setSession: (token: string | null) => void;
}

const WalletContext = createContext<WalletState | null>(null);

const ADDRESS_KEY = "oath.address";
const sessionKey = (address: string) => `oath.session.${address}`;

// Earlier builds stored the demo account as the connected wallet; forget it.
const LEGACY_DEMO_KEY = "oath.demo";
if (localStorage.getItem(LEGACY_DEMO_KEY)) {
  localStorage.removeItem(LEGACY_DEMO_KEY);
  localStorage.removeItem(ADDRESS_KEY);
}

/**
 * The connected wallet, kept across visits, and the demo account, kept only while the app is open.
 * The demo sits on top of the wallet: leaving the app or exiting the demo brings the wallet back.
 */
export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<string | null>(() => localStorage.getItem(ADDRESS_KEY));
  const [demoAddress, setDemoAddress] = useState<string | null>(null);
  const demo = demoAddress !== null;
  const address = demoAddress ?? wallet;
  const [balances, setBalances] = useState<Balances | null>(null);
  const [walletSession, setWalletSession] = useState<string | null>(() =>
    wallet ? localStorage.getItem(sessionKey(wallet)) : null,
  );
  const session = demo ? null : walletSession;

  const refreshBalance = useCallback(async () => {
    if (!address) return setBalances(null);
    const next = await loadBalances(address).catch(() => null);
    // The demo account's balance carries what its simulated first two weeks won and lost.
    if (next && demo) next.XLM = String(BigInt(next.XLM) + demoNet(demoHistory(address)));
    setBalances(next);
  }, [address, demo]);

  useEffect(() => {
    void refreshBalance();
    const timer = setInterval(refreshBalance, 30_000);
    return () => clearInterval(timer);
  }, [refreshBalance]);

  const value = useMemo<WalletState>(
    () => ({
      address,
      balances,
      session,
      demo,
      async connect(walletId) {
        const next = await connectWallet(walletId);
        localStorage.setItem(ADDRESS_KEY, next);
        setWallet(next);
        setDemoAddress(null);
        setWalletSession(localStorage.getItem(sessionKey(next)));
      },
      async enterDemo() {
        setDemoAddress((await api.demo()).address);
      },
      disconnect() {
        // Exiting the demo goes back to the wallet, if one is connected.
        if (demo) return setDemoAddress(null);
        void disconnectWallet();
        localStorage.removeItem(ADDRESS_KEY);
        setWallet(null);
        setWalletSession(null);
      },
      refreshBalance,
      setSession(token) {
        if (!wallet || demo) return;
        if (token) localStorage.setItem(sessionKey(wallet), token);
        else localStorage.removeItem(sessionKey(wallet));
        setWalletSession(token);
      },
    }),
    [address, wallet, balances, session, demo, refreshBalance],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}

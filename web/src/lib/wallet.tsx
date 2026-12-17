import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { type Balances, balances as loadBalances, connectWallet, disconnectWallet } from "./stellar";

interface WalletState {
  address: string | null;
  /** XLM and USDC, or null before the account is funded. */
  balances: Balances | null;
  session: string | null;
  /** Signed in as the testnet demo account: everything to see, nothing to sign. */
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
const DEMO_KEY = "oath.demo";
const sessionKey = (address: string) => `oath.session.${address}`;

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(() => localStorage.getItem(ADDRESS_KEY));
  const [demo, setDemo] = useState(() => localStorage.getItem(DEMO_KEY) === "1");
  const [balances, setBalances] = useState<Balances | null>(null);
  const [session, setSessionState] = useState<string | null>(() =>
    address ? localStorage.getItem(sessionKey(address)) : null,
  );

  const refreshBalance = useCallback(async () => {
    if (!address) return setBalances(null);
    setBalances(await loadBalances(address).catch(() => null));
  }, [address]);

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
        localStorage.removeItem(DEMO_KEY);
        setAddress(next);
        setDemo(false);
        setSessionState(localStorage.getItem(sessionKey(next)));
      },
      async enterDemo() {
        const { address: next } = await api.demo();
        localStorage.setItem(ADDRESS_KEY, next);
        localStorage.setItem(DEMO_KEY, "1");
        setAddress(next);
        setDemo(true);
        setSessionState(null);
      },
      disconnect() {
        if (!demo) void disconnectWallet();
        localStorage.removeItem(ADDRESS_KEY);
        localStorage.removeItem(DEMO_KEY);
        setAddress(null);
        setDemo(false);
        setSessionState(null);
      },
      refreshBalance,
      setSession(token) {
        if (!address) return;
        if (token) localStorage.setItem(sessionKey(address), token);
        else localStorage.removeItem(sessionKey(address));
        setSessionState(token);
      },
    }),
    [address, balances, session, demo, refreshBalance],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}

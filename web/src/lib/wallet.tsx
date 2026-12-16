import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { connectWallet, disconnectWallet, nativeBalance } from "./stellar";

interface WalletState {
  address: string | null;
  balance: string | null;
  session: string | null;
  /** Connects the wallet picked from listWallets(). */
  connect: (walletId: string) => Promise<void>;
  disconnect: () => void;
  refreshBalance: () => Promise<void>;
  setSession: (token: string | null) => void;
}

const WalletContext = createContext<WalletState | null>(null);

const ADDRESS_KEY = "oath.address";
const sessionKey = (address: string) => `oath.session.${address}`;

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(() => localStorage.getItem(ADDRESS_KEY));
  const [balance, setBalance] = useState<string | null>(null);
  const [session, setSessionState] = useState<string | null>(() =>
    address ? localStorage.getItem(sessionKey(address)) : null,
  );

  const refreshBalance = useCallback(async () => {
    if (!address) return setBalance(null);
    setBalance(await nativeBalance(address).catch(() => null));
  }, [address]);

  useEffect(() => {
    void refreshBalance();
    const timer = setInterval(refreshBalance, 30_000);
    return () => clearInterval(timer);
  }, [refreshBalance]);

  const value = useMemo<WalletState>(
    () => ({
      address,
      balance,
      session,
      async connect(walletId) {
        const next = await connectWallet(walletId);
        localStorage.setItem(ADDRESS_KEY, next);
        setAddress(next);
        setSessionState(localStorage.getItem(sessionKey(next)));
      },
      disconnect() {
        void disconnectWallet();
        localStorage.removeItem(ADDRESS_KEY);
        setAddress(null);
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
    [address, balance, session, refreshBalance],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}

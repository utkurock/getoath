import { useEffect, useRef, useState } from "react";
import { type WalletOption, listWallets } from "../../lib/stellar";

const SHORTLIST = 4;

/**
 * The site's own wallet picker: a dark brand sheet listing every Stellar wallet the kit supports,
 * the ones this browser can use first. Picking one asks it for the account; the others link to
 * where they can be installed.
 */
export function WalletPicker({ onPick, onClose }: { onPick: (walletId: string) => Promise<void>; onClose: () => void }) {
  const [wallets, setWallets] = useState<WalletOption[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listWallets().then(setWallets, () => setError("Could not load wallets."));
  }, []);

  useEffect(() => {
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  async function pick(wallet: WalletOption) {
    setPending(wallet.id);
    setError(null);
    try {
      await onPick(wallet.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect.");
      setPending(null);
    }
  }

  const ready = wallets?.filter((w) => w.available) ?? [];
  const others = wallets?.filter((w) => !w.available) ?? [];
  // Only the most popular wallets to install, until the reader asks for the rest.
  const shown = showAll ? others : others.slice(0, SHORTLIST);

  return (
    <div className="picker-backdrop" onClick={() => !pending && onClose()}>
      <div
        ref={panel}
        className="picker dark"
        role="dialog"
        aria-modal="true"
        aria-labelledby="picker-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="picker-head">
          <div>
            <div className="mono signal">Stellar testnet</div>
            <h2 className="display" id="picker-title">
              Pick a wallet
            </h2>
          </div>
          <button className="chip on-dark" type="button" onClick={onClose} disabled={!!pending} aria-label="Close">
            <svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true">
              <path d="M2 2l10 10M12 2 2 12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}

        {!wallets && !error && <div className="mono muted picker-loading">Looking for wallets…</div>}

        {ready.length > 0 && (
          <section>
            <div className="mono muted picker-label">In this browser</div>
            <ul className="picker-list">
              {ready.map((w, i) => (
                <li key={w.id} style={{ animationDelay: `${i * 50}ms` }}>
                  <button type="button" className="picker-row" onClick={() => pick(w)} disabled={!!pending}>
                    <WalletIcon wallet={w} />
                    <span className="display">{w.name}</span>
                    <span className={pending === w.id ? "tag signal-tag picker-state live-blink" : "tag signal-tag picker-state"}>
                      {pending === w.id ? "Approve in wallet" : "Connect"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {wallets && ready.length === 0 && (
          <p className="picker-empty">No Stellar wallet in this browser yet. Install one below, set it to Testnet, then come back.</p>
        )}

        {others.length > 0 && (
          <section>
            <div className="mono muted picker-label">Get one</div>
            <ul className="picker-list compact">
              {shown.map((w) => (
                <li key={w.id}>
                  <a className="picker-row" href={w.url} target="_blank" rel="noreferrer">
                    <WalletIcon wallet={w} />
                    <span className="display">{w.name}</span>
                    <span className="mono muted picker-state">Install ↗</span>
                  </a>
                </li>
              ))}
            </ul>
            {others.length > SHORTLIST && (
              <button type="button" className="picker-more mono" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                {showAll ? "Fewer wallets" : `More wallets (${others.length - SHORTLIST})`}
                <span aria-hidden="true">{showAll ? "↑" : "↓"}</span>
              </button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

/** The wallet's mark in a slanted frame, its initial when the mark doesn't load. */
function WalletIcon({ wallet }: { wallet: WalletOption }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="picker-icon" aria-hidden="true">
      {broken || !wallet.icon ? wallet.name.slice(0, 1) : <img src={wallet.icon} alt="" onError={() => setBroken(true)} />}
    </span>
  );
}

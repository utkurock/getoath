import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Topo } from "../../components/Topo";
import { api } from "../../lib/api";
import { config } from "../../lib/config";
import { ago, clock, shortAddress } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { useWallet } from "../../lib/wallet";
import { useAccount, useLive } from "./shared";

interface Pairing {
  id: string;
  secret: string;
  expiresAt: number;
  svg: string;
}

export function LinkPhone() {
  const { address, session, setSession } = useWallet();
  const account = useAccount();
  const live = useLive();
  const [pairAgain, setPairAgain] = useState(false);

  if (!address) return null;
  if (session && live.data && !pairAgain) {
    return (
      <section className="panel" style={{ maxWidth: 620 }}>
        <div className="mono muted">Linked phone</div>
        <h2 className="display" style={{ fontSize: 48 }}>
          iPhone linked
        </h2>
        <dl className="kv">
          <div>
            <dt>Device</dt>
            <dd>iPhone · iOS beta</dd>
          </div>
          <div>
            <dt>Linked</dt>
            <dd>{ago(live.data.device?.linkedAt)}</dd>
          </div>
          <div>
            <dt>Last seen</dt>
            <dd>{ago(live.data.device?.lastSeen)}</dd>
          </div>
        </dl>
        <p style={{ fontSize: 14 }}>To unlink, open the app and go to Wallet → Unlink this phone.</p>
        <button className="btn" onClick={() => setPairAgain(true)}>
          Pair again
        </button>
      </section>
    );
  }
  return <Pairing address={address} linked={account.data?.linked ?? false} onPaired={(t) => setSession(t)} />;
}

function Pairing({ address, linked, onPaired }: { address: string; linked: boolean; onPaired: (token: string) => void }) {
  const now = useNow();
  const navigate = useNavigate();
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let alive = true;
    api
      .createPairing(address)
      .then(async (p) => {
        const svg = await QRCode.toString(p.uri, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
        if (!alive) return;
        setError(null);
        setPairing({ id: p.id, secret: p.secret, expiresAt: p.expiresAt, svg });
      })
      .catch(() => {
        if (!alive) return;
        setError("Could not reach OATH. Retrying…");
        setTimeout(() => alive && setGeneration((g) => g + 1), 5000);
      });
    return () => {
      alive = false;
    };
  }, [address, generation]);

  useEffect(() => {
    if (!pairing) return;
    const timer = setInterval(async () => {
      try {
        const res = await api.pairing(pairing.id, pairing.secret);
        if (res.status === "linked" && res.session) {
          clearInterval(timer);
          onPaired(res.session);
          navigate("/app");
        } else if (res.status === "expired") {
          setGeneration((g) => g + 1);
        }
      } catch {
        // keep polling
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [pairing, onPaired, navigate]);

  return (
    <div className="split-screen" style={{ margin: "-28px -32px -64px", background: "var(--white)" }}>
      <section className="left dark">
        <Topo />
        <div style={{ position: "relative", marginTop: "auto", marginBottom: "auto" }}>
          <div className="mono signal">Step 02 / 03 · Link your phone</div>
          <h1 className="display">
            No phone.
            <br />
            No pool.
          </h1>
          <p style={{ maxWidth: 380 }}>
            The web app shows your oaths. It can't prove them. Link the iPhone app once and every pool opens up here
            too.
          </p>
        </div>
        <div className="mono" style={{ position: "relative" }}>
          <span className="dot" style={{ background: "#fff" }} /> Wallet connected · {shortAddress(address)}
        </div>
      </section>
      <section className="right">
        {pairing ? (
          <div
            className="qr"
            role="img"
            aria-label="Pairing QR code"
            dangerouslySetInnerHTML={{ __html: pairing.svg }}
          />
        ) : (
          <div className="qr hatched" aria-busy="true" />
        )}
        <div className="mono muted" style={{ marginTop: 10 }}>
          {pairing ? `Code refreshes in ${clock(pairing.expiresAt - now).slice(3)}` : "Making a code…"}
        </div>
        <ol className="steps-list">
          <li>
            <span className="mono">01</span>
            <span>Open OATH on your iPhone. The beta is on TestFlight.</span>
          </li>
          <li>
            <span className="mono">02</span>
            <span>Go to Wallet, then Link web app, and scan this code.</span>
          </li>
          <li>
            <span className="mono">03</span>
            <span>Allow Apple Health, Motion and Location on the phone.</span>
          </li>
        </ol>
        <div className="notice mono">
          <span className="dot" /> {linked ? "Phone linked · waiting for the scan" : "Waiting for your phone"}
        </div>
        {error && <p className="notice error">{error}</p>}
        <p style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
          {config.testflightUrl && (
            <a className="link" href={config.testflightUrl} target="_blank" rel="noreferrer">
              No app yet? Join the TestFlight
            </a>
          )}
          <Link className="link" to="/app/pools">
            Just browse pools
          </Link>
        </p>
      </section>
    </div>
  );
}

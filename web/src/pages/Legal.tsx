import { type ReactNode, useEffect } from "react";
import { useLocation } from "react-router";
import { SiteFooter, SiteNav } from "../components/Site";
import { scrollToSection } from "../lib/motion";
import "./legal.css";

/** Terms and privacy on one page, inside the site's menu and footer. /terms and /privacy open at their section. */
export function Legal() {
  const { pathname } = useLocation();
  useEffect(() => {
    const id = pathname.slice(1);
    if (id === "terms" || id === "privacy") scrollToSection(id);
  }, [pathname]);

  return (
    <div className="legal page-in">
      <header className="legal-hero dark">
        <SiteNav />
        <div className="wrap legal-title">
          <div className="mono signal">Beta · Stellar testnet</div>
          <h1 className="display">
            Terms &amp; <span className="signal">Privacy</span>
          </h1>
          <p>How pools work, what we keep, and what never leaves your phone.</p>
        </div>
      </header>

      <main className="wrap legal-body">
        <nav className="legal-toc" aria-label="On this page">
          <TocLink id="terms" n="01" label="Terms" />
          <TocLink id="privacy" n="02" label="Privacy" />
        </nav>
        <div className="legal-content">
          <Terms />
          <Privacy />
        </div>
      </main>

      <footer className="legal-footer dark">
        <div className="wrap">
          <SiteFooter />
        </div>
      </footer>
    </div>
  );
}

/** Glides to a section of this page without writing #id into the address. */
function TocLink({ id, n, label }: { id: string; n: string; label: string }) {
  return (
    <a
      href={`#${id}`}
      onClick={(e) => {
        e.preventDefault();
        scrollToSection(id);
      }}
    >
      <span className="legal-n">{n}</span> {label}
    </a>
  );
}

function Section({ id, n, title, children }: { id: string; n: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="legal-section">
      <div className="legal-n">{n}</div>
      <h2 className="display">{title}</h2>
      {children}
    </section>
  );
}

function Terms() {
  return (
    <Section id="terms" n="01" title="Terms">
      <p>
        OATH is a beta running on the Stellar <b>testnet</b>. Testnet XLM has no monetary value and the network may be
        reset at any time.
      </p>
      <p>
        Committing to a pool locks your stake in the pool contract until settlement. There is no way out once you commit.
        If you meet the goal before the pool closes at 23:59 UTC, you are paid your stake plus an even share of the missed
        stakes, minus a 10% protocol fee on the missed stakes. If you miss it, your stake goes to the finishers, or to the
        treasury when nobody finishes.
      </p>
      <p>
        Activities are checked before a finish is recorded. Proofs that do not look like a person running or walking are
        rejected. The software is provided as is, without warranty of any kind.
      </p>
    </Section>
  );
}

function Privacy() {
  return (
    <Section id="privacy" n="02" title="Privacy">
      <p>
        <b>Your route never leaves your phone.</b> The iPhone app reads GPS, Apple Health and motion data on the device and
        sends only a summary of each activity: start and end time, distance, steps, per-kilometer splits and how long
        the phone detected vehicle or cycling motion.
      </p>
      <p>
        Our server stores that summary, your Stellar address, your phone's public device key and the time it was last
        seen. On-chain, anyone can see which pools an address entered and whether it finished.
      </p>
      <p>
        We do not use analytics or advertising trackers. To remove your device link, unlink the phone from the app's
        Wallet screen.
      </p>
    </Section>
  );
}

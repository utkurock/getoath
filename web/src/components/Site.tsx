import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { scrollToSection } from "../lib/motion";
import { ThemeSwitch } from "../lib/theme";
import { Logo } from "./Logo";
import "./site.css";

/**
 * A link to a section of the landing page. It glides there without writing #id into the address;
 * from another page it opens the landing page and hands it the section to glide to.
 */
export function SectionLink({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (pathname === "/") scrollToSection(id);
    else navigate("/", { state: { section: id } });
  }
  return (
    <a className={className} href={`/#${id}`} onClick={onClick}>
      {children}
    </a>
  );
}

/** The top menu. */
export function SiteNav({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <nav className={`site-nav wrap ${className}`} style={style}>
      <Logo />
      <ul>
        <li>
          <SectionLink id="how">How it works</SectionLink>
        </li>
        <li>
          <SectionLink id="split">The split</SectionLink>
        </li>
        <li>
          <SectionLink id="proof">Proof</SectionLink>
        </li>
        <li>
          <Link to="/app/faucet">Faucet</Link>
        </li>
        <li>
          <Link to="/app/demo">Try the demo</Link>
        </li>
        <li>
          <Link className="btn light small" to="/app">
            Open web app
          </Link>
        </li>
      </ul>
    </nav>
  );
}

/** The footer row: the domain, the theme switch and the outside links. */
export function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <div className={`footer ${className}`}>
      <div className="footer-brand">
        <a className="display footer-domain" href="https://getoath.run">
          getoath<span className="signal">.run</span>
        </a>
        <span className="mono muted">Built on Stellar Testnet</span>
      </div>
      <ThemeSwitch />
      <nav className="footer-links mono" aria-label="Footer">
        <Link to="/app/faucet">Faucet</Link>
        <Link to="/app/demo">Demo</Link>
        <Link to="/legal">Terms &amp; Privacy</Link>
        <a href="https://github.com/utkurock/getoath" target="_blank" rel="noreferrer">
          GitHub
        </a>
        <a href="https://x.com/Utkurocks" target="_blank" rel="noreferrer">
          Contact
        </a>
      </nav>
    </div>
  );
}

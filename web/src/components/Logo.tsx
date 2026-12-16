import { Link } from "react-router";

/** OATH.run: the wordmark in the display face, the domain in signal orange. */
export function Logo({ to = "/", size = 32, onDoubleClick }: { to?: string; size?: number; onDoubleClick?: () => void }) {
  return (
    <Link to={to} onDoubleClick={onDoubleClick} className="display" style={{ fontSize: size, textDecoration: "none" }} aria-label="OATH.run home">
      OATH<span style={{ color: "var(--signal)" }}>.run</span>
    </Link>
  );
}

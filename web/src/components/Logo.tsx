import { Link } from "react-router";

export function Logo({ to = "/", size = 32 }: { to?: string; size?: number }) {
  return (
    <Link to={to} className="display" style={{ fontSize: size, textDecoration: "none" }} aria-label="OATH home">
      OATH
    </Link>
  );
}

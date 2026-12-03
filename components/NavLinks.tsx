"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ADMIN_PRIMARY = [
  { href: "/", label: "Dashboard" },
  { href: "/calendar", label: "Calendar" },
  { href: "/requests", label: "Requests" },
];

const ADMIN_MORE = [
  { href: "/outbox", label: "Outbox" },
  { href: "/analytics", label: "Analytics" },
  { href: "/audit", label: "Audit" },
  { href: "/api-docs", label: "API" },
];

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/**
 * Role-aware top navigation. The current page is highlighted and announced
 * with aria-current, the admin's everyday pages stay one click away, the
 * reference pages fold into "More", and booking a puja is one click from
 * anywhere via the saffron button (/?new=1 opens the booking modal).
 */
export function NavLinks({ role }: { role: "admin" | "customer" }) {
  const pathname = usePathname();

  if (role === "customer") {
    return (
      <nav className="nav" aria-label="Devotee">
        <Link href="/my" aria-current={isActive(pathname, "/my") ? "page" : undefined} className={isActive(pathname, "/my") ? "active" : undefined}>
          My Pujas
        </Link>
      </nav>
    );
  }

  const moreActive = ADMIN_MORE.some((l) => isActive(pathname, l.href));

  return (
    <nav className="nav" aria-label="Admin">
      {ADMIN_PRIMARY.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={isActive(pathname, l.href) ? "page" : undefined}
          className={isActive(pathname, l.href) ? "active" : undefined}
        >
          {l.label}
        </Link>
      ))}
      <details className={`nav-more${moreActive ? " active" : ""}`}>
        <summary aria-current={moreActive ? "page" : undefined}>More</summary>
        <div className="nav-more-menu">
          {ADMIN_MORE.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={isActive(pathname, l.href) ? "page" : undefined}
              className={isActive(pathname, l.href) ? "active" : undefined}
            >
              {l.label}
            </Link>
          ))}
        </div>
      </details>
      <Link className="nav-cta" href="/?new=1">
        + Book a puja
      </Link>
    </nav>
  );
}

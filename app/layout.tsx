import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { UserMenu } from "@/components/UserMenu";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aaradhya Setu - Puja Booking Workflow",
  description:
    "Booking workflow and notification system for puja bookings (SDE Intern assignment, Option 3).",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <div className="brand">
              <span className="brand-mark">🪔</span>
              <div>
                <div className="brand-name">Aaradhya Setu</div>
                <div className="brand-sub">
                  {user?.role === "customer"
                    ? "Devotee Portal"
                    : "Booking Workflow Admin"}
                </div>
              </div>
            </div>
            <nav className="nav">
              {user?.role === "admin" && (
                <>
                  <Link href="/">Dashboard</Link>
                  <Link href="/outbox">WhatsApp Outbox</Link>
                </>
              )}
              {user?.role === "customer" && <Link href="/my">My Pujas</Link>}
            </nav>
            {user && <UserMenu name={user.name} role={user.role} />}
          </div>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}

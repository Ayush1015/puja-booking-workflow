import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aaradhya Setu - Booking Workflow Admin",
  description:
    "Booking workflow and notification system for puja bookings (SDE Intern assignment, Option 3).",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <div className="brand">
              <span className="brand-mark">🪔</span>
              <div>
                <div className="brand-name">Aaradhya Setu</div>
                <div className="brand-sub">Booking Workflow Admin</div>
              </div>
            </div>
            <nav className="nav">
              <Link href="/">Dashboard</Link>
              <Link href="/outbox">WhatsApp Outbox</Link>
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}

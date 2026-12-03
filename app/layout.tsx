import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { UserMenu } from "@/components/UserMenu";
import { NavLinks } from "@/components/NavLinks";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aaradhya Setu - Puja Booking Workflow",
  description:
    "Booking workflow and notification system for puja bookings (SDE Intern assignment, Option 3).",
};

/**
 * Applies the saved dark/light theme before first paint so there is no
 * flash of the wrong theme.
 */
const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(!t){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Devotional display font for the brand and page titles. Loaded from
            Google Fonts with a serif fallback, so the app still renders fine
            fully offline. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Yatra+One&display=swap"
          rel="stylesheet"
        />
      </head>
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
            {user && <NavLinks role={user.role} />}
            {user && <UserMenu name={user.name} role={user.role} />}
          </div>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}

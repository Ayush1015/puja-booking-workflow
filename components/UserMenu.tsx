"use client";

import { useEffect, useState } from "react";

/** Signed-in user chip, dark/light toggle, and logout for the top bar. */
export function UserMenu({ name, role }: { name: string; role: string }) {
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.getAttribute("data-theme") === "dark");
  }, []);

  function toggleTheme() {
    const next = dark ? "light" : "dark";
    setDark(!dark);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      // private mode: theme simply won't persist
    }
  }

  async function signOut() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div className="user-menu">
      <button
        className="theme-toggle"
        onClick={toggleTheme}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
        title={dark ? "Light mode" : "Dark mode"}
      >
        {dark ? "☀️" : "🌙"}
      </button>
      <span className="user-chip">
        {name}
        <span className="user-role">{role === "admin" ? "Team" : "Devotee"}</span>
      </span>
      <button className="logout-btn" onClick={signOut} disabled={busy}>
        {busy ? "Signing out..." : "Sign out"}
      </button>
    </div>
  );
}

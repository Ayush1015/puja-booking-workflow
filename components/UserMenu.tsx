"use client";

import { useState } from "react";

/** Signed-in user chip + logout button for the top bar. */
export function UserMenu({ name, role }: { name: string; role: string }) {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div className="user-menu">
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

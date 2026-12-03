"use client";

import { useState } from "react";

/**
 * Devotee self-registration. A real account is created (scrypt-hashed
 * password in the users table) and the devotee is signed in immediately.
 * Bookings made with the same phone number appear in their portal.
 */
export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, phone, password }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not create the account");
      setBusy(false);
      return;
    }
    window.location.assign("/my");
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <span className="brand-mark">🪔</span>
          <h1>Create your account</h1>
          <p className="muted">
            Bookings made with your phone number show up in your portal, with
            email + WhatsApp updates.
          </p>
        </div>

        <label>
          Full name
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </label>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          Phone (WhatsApp)
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91..."
            autoComplete="tel"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            minLength={6}
            required
          />
        </label>

        {error && <p className="login-error">{error}</p>}

        <button className="btn btn-block" disabled={busy}>
          {busy ? "Creating..." : "Create account"}
        </button>
        <p className="muted login-alt">
          Already have an account? <a href="/login">Sign in</a>.
        </p>
      </form>
    </div>
  );
}

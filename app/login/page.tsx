"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Sign-in for both roles: the Aaradhya Setu team (admin) lands on the
 * workflow dashboard, devotees (customer) land on their own puja page.
 * Demo accounts are listed right on the card so the reviewer can try both.
 */
function LoginForm() {
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: identifier, password }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Sign in failed");
      setBusy(false);
      return;
    }
    const data = await res.json();
    const next = params.get("next");
    const target =
      next && next.startsWith("/")
        ? next
        : data.user.role === "admin"
          ? "/"
          : "/my";
    // Hard navigation: guarantees the fresh session cookie is sent and the
    // destination renders with it (router.push + refresh can race the
    // Set-Cookie and leave the form stuck on "Signing in...").
    window.location.assign(target);
  }

  return (
    <form className="login-card" onSubmit={submit}>
      <div className="login-brand">
        <span className="brand-mark">🪔</span>
        <h1>Aaradhya Setu</h1>
        <p className="muted">Sign in to continue</p>
      </div>

      <label>
        Username, email or phone
        <input
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          autoComplete="username"
          placeholder="sneha, sneha.iyer@example.com or +919445667788"
          autoFocus
          required
        />
      </label>
      <label>
        Password
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>

      {error && <p className="login-error">{error}</p>}

      <button className="btn btn-block" disabled={busy}>
        {busy ? "Signing in..." : "Sign in"}
      </button>

      <p className="muted login-alt">
        No password?{" "}
        <a href={`/login/otp${params.get("next") ? `?next=${encodeURIComponent(params.get("next")!)}` : ""}`}>
          Get a login code
        </a>{" "}
        by email or WhatsApp. New devotee? <a href="/signup">Create an account</a>.
      </p>

      <div className="login-demo">
        <span className="muted">Demo accounts</span>
        <div className="login-demo-row">
          <span>
            Team (admin): <code>admin / admin123</code>
          </span>
          <span>
            Devotee: <code>sneha / puja123</code>
          </span>
        </div>
        <span className="muted login-demo-note">
          Devotees sign in with their first name, email or phone; their page
          shows only their own bookings.
        </span>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="login-wrap">
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}

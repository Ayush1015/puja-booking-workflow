"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Passwordless login: the devotee enters their email or phone, receives a
 * 6-digit code (real email via Resend or Brevo / real WhatsApp via Meta when
 * configured; in demo mode the code is shown on screen), and signs in.
 */
function OtpForm() {
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"request" | "verify">("request");
  const [delivery, setDelivery] = useState<string | null>(null);
  const [mockCode, setMockCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/otp/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Could not send the code");
      return;
    }
    setDelivery(data.delivery);
    setMockCode(data.mockCode ?? null);
    setStage("verify");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier, code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Wrong code");
      setBusy(false);
      return;
    }
    const next = params.get("next");
    window.location.assign(
      next && next.startsWith("/")
        ? next
        : data.user.role === "admin"
          ? "/"
          : "/my"
    );
  }

  return (
    <form className="login-card" onSubmit={stage === "request" ? requestCode : verify}>
      <div className="login-brand">
        <span className="brand-mark">🪔</span>
        <h1>Login code</h1>
        <p className="muted">
          We send a 6-digit code to your email or WhatsApp - no password
          needed.
        </p>
      </div>

      {stage === "request" ? (
        <label>
          Email or phone
          <input
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="sneha.iyer@example.com or +919445667788"
            autoFocus
            required
          />
        </label>
      ) : (
        <>
          {delivery && (
            <p className="muted">
              {delivery === "email" && <>Code sent to your email.</>}
              {delivery === "whatsapp" && <>Code sent to your WhatsApp.</>}
              {delivery === "email-mock" && (
                <>Demo mode (no email provider configured) - your code is{" "}
                <code>{mockCode}</code>.</>
              )}
              {(delivery === "whatsapp-mock" || delivery === "whatsapp-failed") && (
                <>Demo mode (no WhatsApp credentials) - your code is{" "}
                <code>{mockCode}</code>.</>
              )}
            </p>
          )}
          <label>
            6-digit code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              autoFocus
              required
            />
          </label>
        </>
      )}

      {error && <p className="login-error">{error}</p>}

      <button className="btn btn-block" disabled={busy}>
        {busy
          ? "Working..."
          : stage === "request"
            ? "Send login code"
            : "Verify and sign in"}
      </button>
      <p className="muted login-alt">
        <a href="/login">Back to password sign in</a>
      </p>
    </form>
  );
}

export default function OtpPage() {
  return (
    <div className="login-wrap">
      <Suspense>
        <OtpForm />
      </Suspense>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ChangeRequest } from "@/lib/types";
import { fmtDate } from "@/lib/format";

/**
 * Reschedule / cancel controls for an upcoming booking. The devotee's
 * request goes into the admin queue; the latest request's status shows here.
 */
export function RequestSection({
  bookingId,
  currentDate,
  latest,
}: {
  bookingId: string;
  currentDate: string;
  latest: ChangeRequest | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"none" | "reschedule" | "cancel">("none");
  const [newDate, setNewDate] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(type: "reschedule" | "cancel") {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/bookings/${bookingId}/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type,
        newDate: type === "reschedule" ? newDate : null,
        reason: reason || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Could not send the request");
      setBusy(false);
      return;
    }
    setMode("none");
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="request-section">
      {latest && (
        <p className="muted">
          Latest request: {latest.type}{" "}
          <span className={`badge ${latest.status === "approved" ? "badge-done" : latest.status === "rejected" ? "badge-cancel" : "badge-plain"}`}>
            {latest.status}
          </span>
        </p>
      )}

      {mode === "none" && (
        <div className="request-actions">
          <button className="btn btn-ghost" onClick={() => setMode("reschedule")}>
            Request reschedule
          </button>
          <button className="btn btn-ghost danger" onClick={() => setMode("cancel")}>
            Request cancellation
          </button>
        </div>
      )}

      {mode === "reschedule" && (
        <div className="request-form">
          <label>
            New puja date (currently {fmtDate(currentDate)})
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </label>
          <label>
            Reason (optional)
            <input value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {error && <p className="login-error">{error}</p>}
          <div className="request-actions">
            <button
              className="btn"
              disabled={busy || !newDate}
              onClick={() => submit("reschedule")}
            >
              {busy ? "Sending..." : "Send request"}
            </button>
            <button className="btn btn-ghost" onClick={() => setMode("none")}>
              Back
            </button>
          </div>
        </div>
      )}

      {mode === "cancel" && (
        <div className="request-form">
          <p>
            Ask the team to cancel this booking? They will confirm over
            WhatsApp.
          </p>
          <label>
            Reason (optional)
            <input value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {error && <p className="login-error">{error}</p>}
          <div className="request-actions">
            <button
              className="btn danger-solid"
              disabled={busy}
              onClick={() => submit("cancel")}
            >
              {busy ? "Sending..." : "Request cancellation"}
            </button>
            <button className="btn btn-ghost" onClick={() => setMode("none")}>
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

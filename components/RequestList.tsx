"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ChangeRequest } from "@/lib/types";
import { fmtDate, fmtTs } from "@/lib/format";

/** The admin's approve/reject queue for devotee change requests. */
export function RequestList({ initial }: { initial: ChangeRequest[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(id: number, decision: "approved" | "rejected") {
    setBusyId(id);
    setError(null);
    const res = await fetch(`/api/requests/${id}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not update the request");
    }
    setBusyId(null);
    router.refresh();
  }

  const pending = initial.filter((r) => r.status === "pending");
  const decided = initial.filter((r) => r.status !== "pending");

  return (
    <>
      {error && <p className="login-error">{error}</p>}
      {pending.length === 0 && (
        <p className="muted">No pending requests. All caught up.</p>
      )}
      <div className="request-grid">
        {pending.map((r) => (
          <section className="card request-card" key={r.id}>
            <div className="request-head">
              <span className={`badge ${r.type === "cancel" ? "badge-cancel" : "badge-plain"}`}>
                {r.type === "cancel" ? "Cancellation" : "Reschedule"}
              </span>
              <span className="muted">{fmtTs(r.created_at)}</span>
            </div>
            <h2>{r.puja_name}</h2>
            <p className="muted">
              <span className="mono">{r.booking_id}</span> · {r.devotee_name}
              <br />
              Currently {r.booking_date ? fmtDate(r.booking_date) : ""}
              {r.type === "reschedule" && r.new_date
                ? ` → requested ${fmtDate(r.new_date)}`
                : ""}
            </p>
            {r.reason && <p className="request-reason">“{r.reason}”</p>}
            <div className="request-actions">
              <button
                className="btn"
                disabled={busyId === r.id}
                onClick={() => decide(r.id, "approved")}
              >
                {busyId === r.id ? "Working..." : "Approve"}
              </button>
              <button
                className="btn btn-ghost"
                disabled={busyId === r.id}
                onClick={() => decide(r.id, "rejected")}
              >
                Reject
              </button>
            </div>
          </section>
        ))}
      </div>

      {decided.length > 0 && (
        <>
          <h2 className="section-head">Recently decided</h2>
          <div className="card table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Devotee</th>
                  <th>Type</th>
                  <th>Outcome</th>
                  <th>Decided</th>
                </tr>
              </thead>
              <tbody>
                {decided.slice(0, 10).map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.booking_id}</td>
                    <td>{r.devotee_name}</td>
                    <td>{r.type}</td>
                    <td>
                      <span
                        className={`badge ${r.status === "approved" ? "badge-done" : "badge-cancel"}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="muted">
                      {r.resolved_at ? fmtTs(r.resolved_at) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

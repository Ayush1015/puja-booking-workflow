"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Assignment, Booking, Notification, Payment, Priest } from "@/lib/types";
import { WORKFLOW, nextStatus } from "@/lib/workflow";
import { fmtDate, fmtTs, inr } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

export interface BookingDetail {
  booking: Booking;
  notifications: Notification[];
  assignment: Assignment | null;
  payment: Payment | null;
}

/**
 * Booking details dialog: workflow stepper, facts, priest assignment,
 * notification history and the advance action. Closes on Esc or by clicking
 * the backdrop.
 */
export function BookingModal({
  detail,
  busy,
  priests,
  onClose,
  onAdvance,
  onAssign,
}: {
  detail: BookingDetail;
  busy: boolean;
  priests: Priest[];
  onClose: () => void;
  onAdvance: (id: string) => void;
  onAssign: (id: string, priestId: number) => Promise<void>;
}) {
  const [assignBusy, setAssignBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const next = nextStatus(detail.booking.status);

  async function assign(priestId: number) {
    setAssignBusy(true);
    try {
      await onAssign(detail.booking.id, priestId);
    } finally {
      setAssignBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="modal modal-enter"
        role="dialog"
        aria-modal="true"
        aria-label={`Booking ${detail.booking.id}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <div className="mono modal-id">{detail.booking.id}</div>
            <div className="muted">
              {detail.booking.devotee_name} · {detail.booking.puja_name}
            </div>
          </div>
          <button className="close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {detail.booking.status !== "Cancelled" && (
          <ol className="stepper">
            {WORKFLOW.map((s) => {
              const reached =
                WORKFLOW.indexOf(s) <=
                WORKFLOW.indexOf(detail.booking.status as (typeof WORKFLOW)[number]);
              return (
                <li key={s} className={reached ? "step reached" : "step"}>
                  <span className="dot" />
                  <span className="step-label">{s}</span>
                </li>
              );
            })}
          </ol>
        )}

        <div className="detail-grid">
          <div>
            <span className="muted">Phone (WhatsApp)</span>
            <br />
            {detail.booking.phone}
          </div>
          <div>
            <span className="muted">Puja date</span>
            <br />
            {fmtDate(detail.booking.booking_date)}
          </div>
          <div>
            <span className="muted">Amount</span>
            <br />
            {inr(detail.booking.amount)}
            {detail.payment?.status === "paid" && (
              <>
                {" "}
                · <Link href={`/receipt/${detail.booking.id}`}>receipt</Link>
              </>
            )}
          </div>
          <div>
            <span className="muted">Status</span>
            <br />
            <StatusBadge status={detail.booking.status} />
          </div>
        </div>

        <div className="assign-row">
          <span className="muted">Priest</span>
          <select
            className="assign-select"
            disabled={assignBusy}
            value={detail.assignment?.priest_id ?? ""}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v) assign(v);
            }}
          >
            <option value="" disabled>
              {assignBusy ? "Assigning..." : "Assign a priest..."}
            </option>
            {priests.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.specialty ? ` (${p.specialty})` : ""}
              </option>
            ))}
          </select>
          {detail.assignment && (
            <span className="muted">
              since {fmtTs(detail.assignment.assigned_at)}
            </span>
          )}
        </div>

        {next ? (
          <button
            className="btn btn-block"
            disabled={busy}
            onClick={() => onAdvance(detail.booking.id)}
          >
            {busy ? "Updating..." : `Advance to ${next}`}
          </button>
        ) : detail.booking.status === "Video Available" ? (
          <Link
            className="btn btn-block watch-btn"
            href={`/video/${detail.booking.id}`}
          >
            Watch the puja video
          </Link>
        ) : null}

        <h3>Notification history</h3>
        <ul className="notif-list">
          {detail.notifications.map((n) => (
            <li key={n.id} className="notif">
              <div className="notif-meta">
                <span className="badge badge-plain">{n.status}</span>
                <span className="muted">
                  {n.channel} → {n.recipient_phone} · {fmtTs(n.created_at)}
                </span>
              </div>
              <div className="notif-msg">{n.message}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

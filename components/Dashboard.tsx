"use client";

import { useCallback, useEffect, useState } from "react";
import type { Booking, Notification, Priest } from "@/lib/types";
import { WORKFLOW } from "@/lib/workflow";
import { StatsBar, type Stats } from "@/components/StatsBar";
import { BookingsTable } from "@/components/BookingsTable";
import { BookingModal, type BookingDetail } from "@/components/BookingModal";
import { NewBookingModal } from "@/components/NewBookingModal";
import { ActivityFeed } from "@/components/ActivityFeed";
import { Toast } from "@/components/Toast";

export function Dashboard() {
  // Any 401 from the admin APIs means the session expired: back to login.
  const onAuthLost = (res: Response) => {
    if (res.status === 401) window.location.href = "/login";
    return res;
  };
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [activity, setActivity] = useState<Notification[]>([]);
  const [priests, setPriests] = useState<Priest[]>([]);
  const [remindersBusy, setRemindersBusy] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [detail, setDetail] = useState<BookingDetail | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  // The top bar's "+ Book a puja" button links here with ?new=1: open the
  // booking modal straight away so booking is one click from any page.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("new") === "1") {
      setNewOpen(true);
    }
  }, []);

  // The list, honouring search + status filter.
  const loadBookings = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    const res = onAuthLost(await fetch(`/api/bookings?${params.toString()}`));
    const data = await res.json();
    setBookings(data.bookings);
  }, [q, status]);

  // Totals + activity feed; refreshed after every mutation.
  const loadMeta = useCallback(async () => {
    const [s, n, pr] = await Promise.all([
      fetch("/api/stats").then((r) => onAuthLost(r).json()),
      fetch("/api/notifications").then((r) => onAuthLost(r).json()),
      fetch("/api/priests").then((r) => onAuthLost(r).json()),
    ]);
    setStats(s);
    setActivity((n.notifications as Notification[]).slice(0, 8));
    setPriests(pr.priests as Priest[]);
  }, []);

  useEffect(() => {
    const t = setTimeout(loadBookings, 150); // light debounce while typing
    return () => clearTimeout(t);
  }, [loadBookings]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  // Auto-dismiss toasts.
  useEffect(() => {
    if (!toast && !error) return;
    const t = setTimeout(() => {
      setToast(null);
      setError(null);
    }, 4000);
    return () => clearTimeout(t);
  }, [toast, error]);

  async function openDetail(id: string) {
    const res = onAuthLost(await fetch(`/api/bookings/${id}`));
    if (res.ok) setDetail(await res.json());
  }

  async function assignPriest(id: string, priestId: number) {
    setError(null);
    const res = onAuthLost(
      await fetch(`/api/bookings/${id}/assign-priest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priestId }),
      })
    );
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not assign the priest");
      return;
    }
    setToast(
      `${priests.find((p) => p.id === priestId)?.name ?? "Priest"} assigned to ${id}. Devotee notified on WhatsApp.`
    );
    // Keep the open dialog in sync with the assignment.
    if (detail?.booking.id === id) {
      const res2 = onAuthLost(await fetch(`/api/bookings/${id}`));
      if (res2.ok) setDetail(await res2.json());
    }
    await loadMeta();
  }

  async function sendReminders() {
    setRemindersBusy(true);
    setError(null);
    try {
      const res = onAuthLost(
        await fetch("/api/reminders/run", { method: "POST" })
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not send reminders");
      } else {
        setToast(
          data.sent > 0
            ? `${data.sent} reminder${data.sent > 1 ? "s" : ""} sent for tomorrow's pujas.`
            : "No reminders due right now."
        );
      }
      await loadMeta();
    } finally {
      setRemindersBusy(false);
    }
  }

  async function advance(id: string, videoUrl?: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = onAuthLost(
        await fetch(`/api/bookings/${id}/advance`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(videoUrl ? { videoUrl } : {}),
        })
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not advance booking");
      } else {
        setToast(
          `${id} moved to "${data.booking.status}". Notification generated and saved.`
        );
        // Keep an open details dialog in sync with the new state.
        if (detail?.booking.id === id) {
          const res2 = onAuthLost(await fetch(`/api/bookings/${id}`));
          if (res2.ok) setDetail(await res2.json());
        }
      }
      await Promise.all([loadBookings(), loadMeta()]);
    } finally {
      setBusyId(null);
    }
  }

  function onCreated(booking: Booking) {
    setNewOpen(false);
    setToast(
      `${booking.id} created for ${booking.devotee_name}. Confirmation notification generated.`
    );
    loadBookings();
    loadMeta();
  }

  return (
    <>
      <div className="page-head">
        <h1>Puja bookings</h1>
        <p className="muted">
          Move each booking through the workflow. Every status change generates
          a WhatsApp notification (mocked) from a template and saves it to the
          notification history.
        </p>
      </div>

      <StatsBar stats={stats} />

      <div className="dash-grid">
        <div>
          <div className="toolbar">
            <input
              className="search"
              placeholder="Search booking ID, devotee or puja..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search bookings"
            />
            <button className="btn" onClick={() => setNewOpen(true)}>
              + New booking
            </button>
            <a className="btn btn-ghost" href="/api/bookings.csv" download>
              Export CSV
            </a>
            <button
              className="btn btn-ghost"
              onClick={sendReminders}
              disabled={remindersBusy}
              title="Send the 24-hour WhatsApp reminders for tomorrow's pujas (also runs automatically every morning)"
            >
              {remindersBusy ? "Sending..." : "Send reminders"}
            </button>
          </div>
          <div className="chips">
            <button
              className={status === "" ? "chip chip-active" : "chip"}
              onClick={() => setStatus("")}
            >
              All
            </button>
            {WORKFLOW.map((s) => (
              <button
                key={s}
                className={status === s ? "chip chip-active" : "chip"}
                onClick={() => setStatus(s)}
              >
                {s}
              </button>
            ))}
            <button
              className={status === "Cancelled" ? "chip chip-active" : "chip"}
              onClick={() => setStatus("Cancelled")}
            >
              Cancelled
            </button>
          </div>

          <BookingsTable
            bookings={bookings}
            busyId={busyId}
            onOpen={openDetail}
            onAdvance={advance}
          />
        </div>

        <ActivityFeed notifications={activity} onOpen={openDetail} />
      </div>

      {detail && (
        <BookingModal
          detail={detail}
          busy={busyId === detail.booking.id}
          priests={priests}
          onClose={() => setDetail(null)}
          onAdvance={advance}
          onAssign={assignPriest}
        />
      )}

      {newOpen && (
        <NewBookingModal
          onClose={() => setNewOpen(false)}
          onCreated={onCreated}
        />
      )}

      {toast && <Toast kind="ok">{toast}</Toast>}
      {error && <Toast kind="err">{error}</Toast>}
    </>
  );
}

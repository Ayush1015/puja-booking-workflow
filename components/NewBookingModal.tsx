"use client";

import { useEffect, useState } from "react";
import type { Booking } from "@/lib/types";

/**
 * "New booking" dialog. Posts to /api/bookings; the server assigns the next
 * booking ID, starts the workflow at "Booking Confirmed" and generates the
 * confirmation notification.
 */
export function NewBookingModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (booking: Booking) => void;
}) {
  const [devoteeName, setDevoteeName] = useState("");
  const [phone, setPhone] = useState("+91");
  const [pujaName, setPujaName] = useState("");
  const [bookingDate, setBookingDate] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    // The API validates again; these checks just give faster feedback.
    if (!devoteeName.trim() || !pujaName.trim()) {
      setError("Devotee name and puja name are required.");
      return;
    }
    if (!/^\+?\d{10,15}$/.test(phone.replace(/[\s-]/g, ""))) {
      setError("Enter a valid phone number (10-15 digits).");
      return;
    }
    if (!bookingDate) {
      setError("Pick a puja date.");
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Amount must be a positive number (INR).");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          devotee_name: devoteeName.trim(),
          phone: phone.replace(/[\s-]/g, ""),
          puja_name: pujaName.trim(),
          booking_date: bookingDate,
          amount: amt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not create the booking.");
      } else {
        onCreated(data.booking);
      }
    } catch {
      setError("Network error - is the server running?");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="modal modal-enter"
        role="dialog"
        aria-modal="true"
        aria-label="New booking"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div className="modal-id">New booking</div>
          <button className="close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <form className="form" onSubmit={submit}>
          <label>
            Devotee name
            <input
              value={devoteeName}
              onChange={(e) => setDevoteeName(e.target.value)}
              placeholder="e.g. Rohan Sharma"
              autoFocus
            />
          </label>
          <label>
            WhatsApp phone
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91..."
            />
          </label>
          <label>
            Puja
            <input
              value={pujaName}
              onChange={(e) => setPujaName(e.target.value)}
              placeholder="e.g. Rudrabhishek"
              list="puja-options"
            />
            <datalist id="puja-options">
              <option value="Rudrabhishek" />
              <option value="Satyanarayan Puja" />
              <option value="Ganesh Puja" />
              <option value="Navagraha Shanti" />
              <option value="Maha Mrityunjaya Jaap" />
              <option value="Durga Saptashati Path" />
              <option value="Lakshmi Puja" />
              <option value="Hanuman Chalisa Path" />
            </datalist>
          </label>
          <div className="form-row">
            <label>
              Puja date
              <input
                type="date"
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
              />
            </label>
            <label>
              Amount (₹)
              <input
                type="number"
                min="1"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="2100"
              />
            </label>
          </div>

          {error && <div className="form-error">{error}</div>}

          <button className="btn btn-block" type="submit" disabled={busy}>
            {busy ? "Creating..." : "Create booking"}
          </button>
          <p className="muted form-note">
            New bookings start at &quot;Booking Confirmed&quot; and a
            confirmation notification is generated immediately.
          </p>
        </form>
      </div>
    </div>
  );
}

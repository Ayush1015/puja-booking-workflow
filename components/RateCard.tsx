"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Star rating + feedback form, shown after the puja video is available. */
export function RateCard({
  bookingId,
  existing,
}: {
  bookingId: string;
  existing: { stars: number; comment: string | null } | null;
}) {
  const router = useRouter();
  const [stars, setStars] = useState(existing?.stars ?? 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (existing) {
    return (
      <div className="rate-card">
        <h3>Your rating</h3>
        <div className="stars static">
          {[1, 2, 3, 4, 5].map((s) => (
            <span key={s} className={s <= existing.stars ? "star on" : "star"}>
              ★
            </span>
          ))}
        </div>
        {existing.comment && <p className="muted">“{existing.comment}”</p>}
        <p className="muted">Dhanyavaad for your feedback!</p>
      </div>
    );
  }

  async function submit() {
    if (stars === 0) {
      setError("Pick a star rating first");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/bookings/${bookingId}/rate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stars, comment: comment || null }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not save the rating");
      setBusy(false);
      return;
    }
    router.refresh();
  }

  return (
    <div className="rate-card">
      <h3>Rate your puja experience</h3>
      <div className="stars">
        {[1, 2, 3, 4, 5].map((s) => (
          <button
            key={s}
            type="button"
            className={s <= (hover || stars) ? "star on" : "star"}
            onMouseEnter={() => setHover(s)}
            onMouseLeave={() => setHover(0)}
            onClick={() => setStars(s)}
            aria-label={`${s} star${s > 1 ? "s" : ""}`}
          >
            ★
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="How was the puja? (optional)"
        rows={2}
      />
      {error && <p className="login-error">{error}</p>}
      <button className="btn" onClick={submit} disabled={busy}>
        {busy ? "Saving..." : "Submit feedback"}
      </button>
    </div>
  );
}

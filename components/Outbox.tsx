"use client";

import { useEffect, useState } from "react";
import type { Notification } from "@/lib/types";
import { fmtTs } from "@/lib/format";

interface Group {
  bookingId: string;
  phone: string;
  items: Notification[];
}

/** Mock WhatsApp outbox: notification history rendered as chat bubbles. */
export function Outbox() {
  const [groups, setGroups] = useState<Group[] | null>(null);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => {
        if (r.status === 401) window.location.href = "/login";
        return r.json();
      })
      .then((data) => {
        const byBooking = new Map<string, Group>();
        for (const n of data.notifications as Notification[]) {
          let g = byBooking.get(n.booking_id);
          if (!g) {
            g = {
              bookingId: n.booking_id,
              phone: n.recipient_phone,
              items: [],
            };
            byBooking.set(n.booking_id, g);
          }
          g.items.push(n);
        }
        // newest message first within each conversation
        for (const g of byBooking.values()) {
          g.items.sort((a, b) => b.created_at.localeCompare(a.created_at));
        }
        setGroups(Array.from(byBooking.values()));
      });
  }, []);

  return (
    <>
      <div className="page-head">
        <h1>WhatsApp outbox</h1>
        <p className="muted">
          Mock channel: these messages are generated from templates and saved
          to the database when a booking changes state. No real WhatsApp API is
          called.
        </p>
      </div>

      <div className="outbox">
        {groups === null &&
          Array.from({ length: 3 }).map((_, i) => (
            <section key={i} className="card thread">
              <div className="thread-head">
                <span className="skeleton skeleton-text" />
              </div>
              <div className="chat">
                <span className="skeleton skeleton-line" />
                <span className="skeleton skeleton-line" />
              </div>
            </section>
          ))}
        {groups !== null &&
          groups.map((g, i) => (
            <section
              key={g.bookingId}
              className="card thread row-enter"
              style={{ "--i": i } as React.CSSProperties}
            >
              <div className="thread-head">
                <span className="mono">{g.bookingId}</span>
                <span className="muted">{g.phone}</span>
              </div>
              <div className="chat">
                {g.items.map((n) => (
                  <div key={n.id} className="bubble">
                    <div className="bubble-text">{n.message}</div>
                    <div className="bubble-meta">
                      {fmtTs(n.created_at)} <span className="tick">✓✓</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
      </div>
    </>
  );
}

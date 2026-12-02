"use client";

import type { Notification } from "@/lib/types";
import { fmtTs } from "@/lib/format";

/**
 * Latest notifications across all bookings. Clicking an item opens that
 * booking's details.
 */
export function ActivityFeed({
  notifications,
  onOpen,
}: {
  notifications: Notification[];
  onOpen: (bookingId: string) => void;
}) {
  return (
    <aside className="card activity">
      <h2 className="activity-title">Recent notifications</h2>
      {notifications.length === 0 && (
        <p className="muted">No notifications yet.</p>
      )}
      <ul>
        {notifications.map((n, i) => (
          <li
            key={n.id}
            className="activity-item row-enter"
            style={{ "--i": i } as React.CSSProperties}
            onClick={() => onOpen(n.booking_id)}
          >
            <div className="activity-meta">
              <span className="mono">{n.booking_id}</span>
              <span className="muted">{fmtTs(n.created_at)}</span>
            </div>
            <div className="activity-msg">{n.message}</div>
          </li>
        ))}
      </ul>
    </aside>
  );
}

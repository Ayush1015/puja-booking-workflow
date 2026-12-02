import type { BookingStatus } from "@/lib/types";
import { WORKFLOW } from "@/lib/workflow";
import { inr } from "@/lib/format";

export interface Stats {
  total: number;
  revenue: number;
  byStatus: Record<BookingStatus, number>;
}

/** Totals row at the top of the dashboard. Shows skeleton cards while loading. */
export function StatsBar({ stats }: { stats: Stats | null }) {
  if (!stats) {
    return (
      <div className="stats">
        {Array.from({ length: 6 }).map((_, i) => (
          <div className="stat-card" key={i}>
            <span className="skeleton skeleton-text" />
            <span className="skeleton skeleton-label" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="stats">
      <div className="stat-card">
        <span className="stat-value">{stats.total}</span>
        <span className="stat-label">Total bookings</span>
      </div>
      <div className="stat-card">
        <span className="stat-value">{inr(stats.revenue)}</span>
        <span className="stat-label">Revenue</span>
      </div>
      {WORKFLOW.map((s) => (
        <div className="stat-card" key={s}>
          <span className="stat-value">{stats.byStatus[s]}</span>
          <span className="stat-label">{s}</span>
        </div>
      ))}
    </div>
  );
}

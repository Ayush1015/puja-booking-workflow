import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getAnalytics } from "@/lib/db";
import { fmtDate, inr } from "@/lib/format";
import { WORKFLOW } from "@/lib/workflow";

export const dynamic = "force-dynamic";

/** Pure-CSS horizontal bar (width as a percentage of the max value). */
function Bars({
  rows,
  label,
  value,
  display,
}: {
  rows: unknown[];
  label: (r: never) => string;
  value: (r: never) => number;
  display: (r: never) => string;
}) {
  const typed = rows as Record<string, unknown>[];
  const max = Math.max(1, ...typed.map((r) => value(r as never)));
  return (
    <div className="bars">
      {typed.map((r, i) => (
        <div className="bar-row" key={i}>
          <span className="bar-label">{label(r as never)}</span>
          <span className="bar-track">
            <span
              className="bar-fill"
              style={{ width: `${(value(r as never) / max) * 100}%` }}
            />
          </span>
          <span className="bar-value">{display(r as never)}</span>
        </div>
      ))}
    </div>
  );
}

/** Admin analytics: revenue, workflow funnel, collections, ratings. */
export default async function AnalyticsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/analytics");
  if (user.role !== "admin") redirect("/my");

  const a = await getAnalytics();
  const statusRows: { label: string; n: number }[] = WORKFLOW.map((s) => ({
    label: s,
    n: a.byStatus[s] ?? 0,
  }));
  if (a.byStatus["Cancelled"])
    statusRows.push({ label: "Cancelled", n: a.byStatus["Cancelled"] });

  return (
    <>
      <div className="page-head">
        <h1>Analytics</h1>
        <p className="muted">
          Revenue, workflow funnel, collections and devotee feedback.
        </p>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value">{inr(a.payments.collectedAmount)}</div>
          <div className="stat-label">Collected ({a.payments.collected} payments)</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{a.payments.pending}</div>
          <div className="stat-label">Payments pending</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{a.upcomingWeek}</div>
          <div className="stat-label">Pujas in the next 7 days</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">
            {a.ratings.average === null ? "-" : `${a.ratings.average} / 5`}
          </div>
          <div className="stat-label">
            Avg devotee rating ({a.ratings.count})
          </div>
        </div>
      </div>

      <div className="analytics-grid">
        <section className="card">
          <h2>Revenue by puja date</h2>
          {a.revenueByDay.length === 0 ? (
            <p className="muted">No bookings yet.</p>
          ) : (
            <Bars
              rows={a.revenueByDay}
              label={(r: { date: string }) => fmtDate(r.date)}
              value={(r: { amount: number }) => r.amount}
              display={(r: { amount: number }) => inr(r.amount)}
            />
          )}
        </section>

        <section className="card">
          <h2>Bookings by stage</h2>
          <Bars
            rows={statusRows}
            label={(r: { label: string }) => r.label}
            value={(r: { n: number }) => r.n}
            display={(r: { n: number }) => String(r.n)}
          />
        </section>

        <section className="card">
          <h2>Top pujas by revenue</h2>
          <Bars
            rows={a.topPujas}
            label={(r: { puja_name: string }) => r.puja_name}
            value={(r: { revenue: number }) => r.revenue}
            display={(r: { revenue: number; count: number }) =>
              `${inr(r.revenue)} · ${r.count}`
            }
          />
        </section>
      </div>
    </>
  );
}

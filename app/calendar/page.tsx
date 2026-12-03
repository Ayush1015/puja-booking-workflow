import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getAssignmentMap, listBookings } from "@/lib/db";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Puja schedule calendar (admin): a month grid with each day's pujas and
 * their assigned priests. Read-only; assignments happen from the booking
 * details dialog on the dashboard.
 */
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/calendar");
  if (user.role !== "admin") redirect("/my");

  const { month } = await searchParams;
  const nowIst = new Date(Date.now() + 330 * 60_000);
  const [year, mon] = /^\d{4}-\d{2}$/.test(month ?? "")
    ? month!.split("-").map(Number)
    : [nowIst.getUTCFullYear(), nowIst.getUTCMonth() + 1];

  const bookings = await listBookings();
  const priests = await getAssignmentMap();
  const byDay = new Map<number, typeof bookings>();
  const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  for (const b of bookings) {
    const [by, bm, bd] = b.booking_date.split("-").map(Number);
    if (by === year && bm === mon) {
      const list = byDay.get(bd) ?? [];
      list.push(b);
      byDay.set(bd, list);
    }
  }

  const firstWeekday = new Date(Date.UTC(year, mon - 1, 1)).getUTCDay();
  const prev = new Date(Date.UTC(year, mon - 2, 1));
  const next = new Date(Date.UTC(year, mon, 1));
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

  const cells: (number | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <>
      <div className="page-head calendar-head">
        <div>
          <h1>Puja schedule</h1>
          <p className="muted">
            {MONTHS[mon - 1]} {year} - bookings by puja date, with the
            assigned pandit.
          </p>
        </div>
        <div className="calendar-nav">
          <Link className="btn btn-ghost" href={`/calendar?month=${fmt(prev)}`}>
            &larr; {MONTHS[prev.getUTCMonth()].slice(0, 3)}
          </Link>
          <Link className="btn btn-ghost" href={`/calendar?month=${fmt(next)}`}>
            {MONTHS[next.getUTCMonth()].slice(0, 3)} &rarr;
          </Link>
        </div>
      </div>

      <div className="calendar-grid">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div className="calendar-dow" key={d}>
            {d}
          </div>
        ))}
        {cells.map((day, i) =>
          day === null ? (
            <div className="calendar-cell empty" key={`e${i}`} />
          ) : (
            <div className="calendar-cell" key={day}>
              <div className="calendar-day">{day}</div>
              {(byDay.get(day) ?? []).map((b) => (
                <div className="calendar-booking" key={b.id}>
                  <div className="calendar-booking-top">
                    <span className="calendar-puja">{b.puja_name}</span>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className="muted calendar-meta">
                    {b.devotee_name}
                    {priests[b.id] ? ` · Pandit ${priests[b.id]}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </>
  );
}

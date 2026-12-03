import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { listBookingsByPhone, listNotifications } from "@/lib/db";
import { WORKFLOW } from "@/lib/workflow";
import { fmtDate, fmtTs, inr } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

export const dynamic = "force-dynamic";

/**
 * Devotee portal ("my pujas"): a customer signs in and sees only the
 * bookings made with their phone number - current state, progress through
 * the workflow, the WhatsApp messages they received, and the puja video
 * once it is available. No admin controls here.
 */
export default async function MyPujas() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/my");
  if (user.role === "admin") redirect("/");

  const bookings = user.phone ? await listBookingsByPhone(user.phone) : [];
  const withHistory = await Promise.all(
    bookings.map(async (b) => ({
      booking: b,
      notifications: await listNotifications(b.id),
    }))
  );

  return (
    <>
      <div className="page-head">
        <h1>Namaste, {user.name.split(" ")[0]} 🙏</h1>
        <p className="muted">
          Your puja bookings and their live status. We also WhatsApp you at
          every step.
        </p>
      </div>

      {withHistory.length === 0 && (
        <p className="muted">No bookings yet on this number.</p>
      )}

      <div className="my-grid">
        {withHistory.map(({ booking: b, notifications }) => {
          const done = b.status === "Video Available";
          return (
            <section className="my-card" key={b.id}>
              <div className="my-card-head">
                <div>
                  <h2>{b.puja_name}</h2>
                  <p className="muted">
                    <span className="mono">{b.id}</span> &middot;{" "}
                    {fmtDate(b.booking_date)} &middot; {inr(b.amount)}
                  </p>
                </div>
                <StatusBadge status={b.status} />
              </div>

              <ol className="stepper">
                {WORKFLOW.map((s) => {
                  const reached =
                    WORKFLOW.indexOf(s) <= WORKFLOW.indexOf(b.status);
                  return (
                    <li key={s} className={reached ? "step reached" : "step"}>
                      <span className="dot" />
                      <span className="step-label">{s}</span>
                    </li>
                  );
                })}
              </ol>

              {done && (
                <Link className="btn btn-block watch-btn" href={`/video/${b.id}`}>
                  Watch your puja video
                </Link>
              )}

              <h3>Messages from Aaradhya Setu</h3>
              <ul className="notif-list">
                {notifications.map((n) => (
                  <li key={n.id} className="notif">
                    <div className="notif-meta">
                      <span className="badge badge-plain">{n.status}</span>
                      <span className="muted">{fmtTs(n.created_at)}</span>
                    </div>
                    <div className="notif-msg">{n.message}</div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

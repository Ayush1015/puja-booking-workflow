import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import {
  getRatingMap,
  getRequestsForBookings,
  listBookingsByPhone,
  listNotifications,
  getPaymentMap,
} from "@/lib/db";
import { WORKFLOW } from "@/lib/workflow";
import { fmtDate, fmtTs, inr } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PaySection } from "@/components/PaySection";
import { RateCard } from "@/components/RateCard";
import { RequestSection } from "@/components/RequestSection";

export const dynamic = "force-dynamic";

/**
 * Devotee portal ("my pujas"): a customer signs in and sees only the
 * bookings made with their phone number - live status (auto-refreshing),
 * UPI payment, the WhatsApp messages they received, the puja video, star
 * ratings, and reschedule/cancel requests. No admin controls here.
 */
export default async function MyPujas() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/my");
  if (user.role === "admin") redirect("/");

  const bookings = user.phone ? await listBookingsByPhone(user.phone) : [];
  const ids = bookings.map((b) => b.id);
  const [ratingMap, paymentMap, requestMap] = await Promise.all([
    getRatingMap(),
    getPaymentMap(),
    getRequestsForBookings(ids),
  ]);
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
        <LiveRefresh />
      </div>

      {withHistory.length === 0 && (
        <p className="muted">No bookings yet on this number.</p>
      )}

      <div className="my-grid">
        {withHistory.map(({ booking: b, notifications }) => {
          const done = b.status === "Video Available";
          const cancelled = b.status === "Cancelled";
          const payment = paymentMap[b.id];
          const paid = payment?.status === "paid";
          const rating = ratingMap[b.id] ?? null;
          const latestRequest = requestMap[b.id] ?? null;
          const pendingRequest = latestRequest?.status === "pending";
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

              {cancelled ? (
                <p className="muted">
                  This booking was cancelled. Contact the temple team if this
                  looks wrong.
                </p>
              ) : (
                <ol className="stepper">
                  {WORKFLOW.map((s) => {
                    const reached =
                      WORKFLOW.indexOf(s) <= WORKFLOW.indexOf(b.status as (typeof WORKFLOW)[number]);
                    return (
                      <li key={s} className={reached ? "step reached" : "step"}>
                        <span className="dot" />
                        <span className="step-label">{s}</span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {!cancelled && !paid && (
                <PaySection
                  bookingId={b.id}
                  amount={b.amount}
                  devoteeName={b.devotee_name}
                />
              )}
              {paid && (
                <p className="muted">
                  Paid {inr(payment!.amount)} via {payment!.method} ·{" "}
                  <Link href={`/receipt/${b.id}`}>View receipt</Link>
                </p>
              )}

              {done && (
                <>
                  <Link className="btn btn-block watch-btn" href={`/video/${b.id}`}>
                    Watch your puja video
                  </Link>
                  <RateCard bookingId={b.id} existing={rating} />
                </>
              )}

              {!cancelled && !done && !pendingRequest && (
                <RequestSection
                  bookingId={b.id}
                  currentDate={b.booking_date}
                  latest={latestRequest}
                />
              )}
              {pendingRequest && (
                <p className="muted">
                  Your {latestRequest.type} request is with the team - they
                  will confirm over WhatsApp.
                </p>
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

import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getBooking, getPayment } from "@/lib/db";
import { fmtDate, fmtTs, inr } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Payment receipt. Visible to the devotee who owns the booking and to the
 * team. Print-friendly (the browser's print dialog produces a clean PDF).
 */
export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ bookingId: string }>;
}) {
  const user = await getSessionUser();
  const { bookingId } = await params;
  if (!user) redirect(`/login?next=/receipt/${bookingId}`);

  const booking = await getBooking(bookingId);
  if (!booking) notFound();
  if (user.role !== "admin" && booking.phone !== user.phone) {
    return (
      <div className="card center receipt-card">
        <h1>This receipt belongs to another devotee</h1>
        <p className="muted">Receipts are private to the devotee who paid.</p>
        <Link className="btn" href="/my">
          Go to my pujas
        </Link>
      </div>
    );
  }
  const payment = await getPayment(bookingId);
  if (!payment || payment.status !== "paid") {
    return (
      <div className="card center receipt-card">
        <h1>No payment yet</h1>
        <p className="muted">
          A receipt appears here once the booking is paid.
        </p>
        <Link className="btn" href={user.role === "admin" ? "/" : "/my"}>
          Back
        </Link>
      </div>
    );
  }

  return (
    <div className="card receipt-card">
      <div className="receipt-head">
        <div>
          <div className="brand">
            <span className="brand-mark">🪔</span>
            <div>
              <div className="brand-name">Aaradhya Setu</div>
              <div className="brand-sub">Payment receipt</div>
            </div>
          </div>
        </div>
        <span className="receipt-paid">PAID</span>
      </div>

      <dl className="receipt-rows">
        <div>
          <dt>Receipt no.</dt>
          <dd className="mono">{payment.id}</dd>
        </div>
        <div>
          <dt>Booking</dt>
          <dd className="mono">{booking.id}</dd>
        </div>
        <div>
          <dt>Devotee</dt>
          <dd>{booking.devotee_name}</dd>
        </div>
        <div>
          <dt>Puja</dt>
          <dd>
            {booking.puja_name} · {fmtDate(booking.booking_date)}
          </dd>
        </div>
        <div>
          <dt>Method</dt>
          <dd>
            {payment.method?.toUpperCase()} (
            {payment.gateway === "razorpay" ? "Razorpay" : "Razorpay TEST simulator"})
          </dd>
        </div>
        <div>
          <dt>Gateway ref</dt>
          <dd className="mono">{payment.gateway_payment_id}</dd>
        </div>
        <div>
          <dt>Paid at</dt>
          <dd>{payment.paid_at ? fmtTs(payment.paid_at) : ""}</dd>
        </div>
        <div className="receipt-total">
          <dt>Total</dt>
          <dd>{inr(payment.amount)}</dd>
        </div>
      </dl>

      <p className="muted center">
        Dhanyavaad! This is a computer-generated receipt from the Aaradhya
        Setu booking workflow demo.
      </p>
      <div className="request-actions receipt-actions">
        <Link className="btn btn-ghost" href={user.role === "admin" ? "/" : "/my"}>
          Back
        </Link>
      </div>
    </div>
  );
}

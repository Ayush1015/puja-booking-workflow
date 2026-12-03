import { NextResponse } from "next/server";
import {
  getBooking,
  getPayment,
  markPaymentPaid,
  WorkflowError,
} from "@/lib/db";
import { verifyPaymentSignature } from "@/lib/payments";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/payments/confirm  { bookingId, method, gatewayPaymentId, signature? }
// Marks the payment paid. With a real Razorpay order the callback signature
// is verified against the key secret; the simulator's id is trusted (it
// moves no money).
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const bookingId = String(body.bookingId ?? "").trim();
  if (!bookingId) {
    return NextResponse.json(
      { error: "bookingId is required" },
      { status: 400 }
    );
  }
  const booking = await getBooking(bookingId);
  if (!booking)
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (user.role !== "admin" && booking.phone !== user.phone)
    return NextResponse.json(
      { error: "You can only pay for your own bookings" },
      { status: 403 }
    );

  const payment = await getPayment(bookingId);
  if (!payment)
    return NextResponse.json(
      { error: "Start the payment first" },
      { status: 409 }
    );

  if (payment.gateway === "razorpay" && payment.status === "created") {
    const ok = verifyPaymentSignature(
      payment.gateway_order_id ?? "",
      String(body.gatewayPaymentId ?? ""),
      String(body.signature ?? "")
    );
    if (!ok)
      return NextResponse.json(
        { error: "Payment signature verification failed" },
        { status: 400 }
      );
  }

  try {
    const paid = await markPaymentPaid(
      bookingId,
      {
        method: String(body.method ?? "upi"),
        gatewayPaymentId: String(
          body.gatewayPaymentId ?? `pay_sim_${Date.now().toString(36)}`
        ),
      },
      user.name
    );
    return NextResponse.json({ payment: paid });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

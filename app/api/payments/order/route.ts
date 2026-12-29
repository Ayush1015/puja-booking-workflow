import { NextResponse } from "next/server";
import { getBooking, startPayment, WorkflowError } from "@/lib/db";
import { createGatewayOrder, paymentMode } from "@/lib/payments";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/payments/order  { bookingId }
// Starts a payment: stores the row and creates the gateway order. With
// Razorpay TEST keys configured this is a real Razorpay test order; without
// them it is the built-in simulator (no keys, no money, always demoable).
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const bookingId = String(body.bookingId ?? "");
  const booking = await getBooking(bookingId);
  if (!booking)
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (user.role !== "admin" && booking.phone !== user.phone)
    return NextResponse.json(
      { error: "You can only pay for your own bookings" },
      { status: 403 }
    );
  try {
    const { payment, keyId, reused } = await startPayment(
      bookingId,
      createGatewayOrder
    );
    return NextResponse.json({ payment, keyId, reused, mode: paymentMode() });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    const message = err instanceof Error ? err.message : "Gateway error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

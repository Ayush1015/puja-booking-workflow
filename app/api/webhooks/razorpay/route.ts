import { NextResponse } from "next/server";
import {
  appendAudit,
  findPaymentByOrderId,
  markPaymentPaid,
  WorkflowError,
} from "@/lib/db";
import { fetchGatewayPayment, verifyWebhookSignature } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Razorpay webhook: the authoritative payment confirmation.
//
// Until this existed a booking was only marked paid if the devotee's browser
// stayed open through checkout. Now Razorpay tells us directly:
//   payment.captured - read the payment back from the API, check the amount
//                      and order match the row we created, then mark it paid
//                      (idempotent: markPaymentPaid returns early if paid)
//   payment.failed   - recorded in the audit log, the booking stays unpaid
//
// The signature covers the raw body and uses RAZORPAY_WEBHOOK_SECRET, set in
// the Razorpay dashboard when the webhook is created.

interface RazorpayEvent {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } };
  };
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }

  let event: RazorpayEvent;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const entity = event.payload?.payment?.entity;
  if (!entity?.id) return NextResponse.json({ ok: true, ignored: "no payment entity" });

  if (event.event === "payment.failed") {
    await appendAudit(
      entity.order_id ?? entity.id,
      "payment-failed",
      "razorpay-webhook",
      `Razorpay reported ${entity.status ?? "failed"} for payment ${entity.id}`
    );
    return NextResponse.json({ ok: true, handled: "payment.failed" });
  }

  if (event.event !== "payment.captured" && event.event !== "order.paid") {
    return NextResponse.json({ ok: true, ignored: event.event ?? "unknown" });
  }

  // Trust Razorpay's own record, not the webhook body alone.
  const gateway = await fetchGatewayPayment(entity.id);
  if (!gateway) return NextResponse.json({ error: "could not verify payment" }, { status: 502 });
  if (gateway.status !== "captured" && gateway.status !== "authorized") {
    return NextResponse.json({ ok: true, ignored: `payment ${gateway.status}` });
  }

  const payment = await findPaymentByOrderId(
    gateway.order_id ?? entity.order_id ?? ""
  );
  if (!payment) {
    return NextResponse.json({ error: "no local payment for this order" }, { status: 404 });
  }
  if (gateway.amount !== payment.amount * 100) {
    await appendAudit(
      payment.booking_id,
      "payment-mismatch",
      "razorpay-webhook",
      `Razorpay captured ${gateway.amount} paise but the booking expects ${payment.amount * 100}`
    );
    return NextResponse.json({ error: "amount mismatch" }, { status: 409 });
  }

  try {
    await markPaymentPaid(
      payment.booking_id,
      { method: gateway.method ?? "upi", gatewayPaymentId: gateway.id },
      "razorpay-webhook"
    );
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ ok: true, note: err.message });
    throw err;
  }
  return NextResponse.json({ ok: true, handled: "payment.captured", booking: payment.booking_id });
}

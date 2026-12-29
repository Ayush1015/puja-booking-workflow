import { NextResponse } from "next/server";
import {
  appendAudit,
  decideChangeRequest,
  getPayment,
  WorkflowError,
} from "@/lib/db";
import { refundPayment } from "@/lib/payments";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/requests/:id/decide  { decision: "approved"|"rejected" }
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (user.role !== "admin")
    return NextResponse.json(
      { error: "This area is for the Aaradhya Setu team" },
      { status: 403 }
    );
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const decision = String(body.decision ?? "");
  if (decision !== "approved" && decision !== "rejected") {
    return NextResponse.json(
      { error: 'decision must be "approved" or "rejected"' },
      { status: 400 }
    );
  }
  try {
    const request = await decideChangeRequest(Number(id), decision, user.name);

    // Cancelling a paid booking refunds it for real. The cancellation itself
    // already stands; a failed refund is reported back and audited instead of
    // being silently swallowed.
    let refund: { refunded: boolean; refundId: string | null; reason: string } | null = null;
    if (decision === "approved" && request.type === "cancel") {
      const payment = await getPayment(request.booking_id);
      if (payment && payment.status === "paid" && payment.gateway_payment_id) {
        refund = await refundPayment(payment.gateway_payment_id, payment.amount * 100);
        await appendAudit(
          request.booking_id,
          "refund",
          user.name,
          refund.refunded
            ? `Refunded Rs ${payment.amount.toLocaleString("en-IN")} (${refund.refundId ?? "no id"})`
            : `Refund failed: ${refund.reason}`
        );
      }
    }

    return NextResponse.json({ request, refund });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

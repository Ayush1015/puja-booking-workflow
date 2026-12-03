import { NextResponse } from "next/server";
import { getAssignment, getBooking, getPayment, listNotifications } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/bookings/:id  -> booking details + notifications + priest + payment
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await adminGuard();
  if (denied) return denied;
  const { id } = await params;
  const booking = await getBooking(id);
  if (!booking) {
    return NextResponse.json(
      { error: `Booking ${id} not found` },
      { status: 404 }
    );
  }
  const [notifications, assignment, payment] = await Promise.all([
    listNotifications(id),
    getAssignment(id),
    getPayment(id),
  ]);
  return NextResponse.json({ booking, notifications, assignment, payment });
}

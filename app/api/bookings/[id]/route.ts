import { NextResponse } from "next/server";
import { getBooking, listNotifications } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/bookings/:id  -> booking details + its notification history
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const booking = await getBooking(id);
  if (!booking) {
    return NextResponse.json(
      { error: `Booking ${id} not found` },
      { status: 404 }
    );
  }
  return NextResponse.json({
    booking,
    notifications: await listNotifications(id),
  });
}

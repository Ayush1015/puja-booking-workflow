import { NextResponse } from "next/server";
import { getBooking, rateBooking, WorkflowError } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/bookings/:id/rate  { stars, comment }
// The devotee rates their own puja after the video is available.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { id } = await params;
  const booking = await getBooking(id);
  if (!booking)
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (user.role !== "admin" && booking.phone !== user.phone)
    return NextResponse.json(
      { error: "You can only rate your own bookings" },
      { status: 403 }
    );
  const body = await req.json().catch(() => ({}));
  try {
    const rating = await rateBooking(
      id,
      Number(body.stars),
      body.comment ? String(body.comment).slice(0, 500) : null,
      user.name
    );
    return NextResponse.json({ rating });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

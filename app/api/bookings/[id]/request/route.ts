import { NextResponse } from "next/server";
import { createChangeRequest, getBooking, WorkflowError } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/bookings/:id/request  { type: "reschedule"|"cancel", newDate?, reason? }
// The devotee asks for a reschedule or cancellation; the admin team decides.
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
      { error: "You can only change your own bookings" },
      { status: 403 }
    );
  const body = await req.json().catch(() => ({}));
  const type = String(body.type ?? "");
  if (type !== "reschedule" && type !== "cancel") {
    return NextResponse.json(
      { error: 'type must be "reschedule" or "cancel"' },
      { status: 400 }
    );
  }
  try {
    const request = await createChangeRequest(
      id,
      type,
      {
        new_date: body.newDate ? String(body.newDate) : null,
        reason: body.reason ? String(body.reason).slice(0, 300) : null,
      },
      user.name
    );
    return NextResponse.json({ request });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

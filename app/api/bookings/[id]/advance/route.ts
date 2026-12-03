import { NextResponse } from "next/server";
import { advanceBooking, WorkflowError } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/bookings/:id/advance
// Moves the booking one step forward in the workflow and returns the updated
// booking plus the notification that was generated for the new state.
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await adminGuard();
  if (denied) return denied;
  const { id } = await params;
  try {
    const result = await advanceBooking(id);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof WorkflowError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

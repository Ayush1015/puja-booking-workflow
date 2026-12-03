import { NextResponse } from "next/server";
import { advanceBooking, WorkflowError } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/bookings/:id/advance
// Moves the booking one step forward in the workflow and returns the updated
// booking plus the notification that was generated for the new state.
export async function POST(
  _req: Request,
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
  try {
    const result = await advanceBooking(id, user.name);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof WorkflowError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

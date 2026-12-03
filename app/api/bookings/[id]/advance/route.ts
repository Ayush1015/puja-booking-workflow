import { NextResponse } from "next/server";
import { advanceBooking, WorkflowError } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/bookings/:id/advance   { videoUrl? }
// Moves the booking one step forward in the workflow and returns the updated
// booking plus the notification that was generated for the new state.
// Advancing into "Video Available" attaches the puja's video (link or an
// uploaded-file URL); it is required if the booking has none yet.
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
  let videoUrl: string | undefined;
  try {
    const body = await req.json();
    if (body && typeof body.videoUrl === "string") videoUrl = body.videoUrl;
  } catch {
    // empty body is fine for non-video transitions
  }
  try {
    const result = await advanceBooking(id, user.name, videoUrl);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof WorkflowError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

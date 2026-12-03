import { NextRequest, NextResponse } from "next/server";
import { setBookingVideo, WorkflowError } from "@/lib/db";
import { adminGuard } from "@/lib/auth";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/bookings/:id/video  { url }
// Attach or replace the booking's puja video (admin).
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await adminGuard();
  if (denied) return denied;
  const user = await getSessionUser();
  const { id } = await params;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  try {
    const booking = await setBookingVideo(
      id,
      String(body.url ?? ""),
      user?.name ?? "admin"
    );
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

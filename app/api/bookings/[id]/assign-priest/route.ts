import { NextResponse } from "next/server";
import { assignPriest, WorkflowError } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/bookings/:id/assign-priest  { priestId }
// Assigns (or re-assigns) the priest for a booking: audit log + a WhatsApp
// message to the devotee with the pandit's name.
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
  const priestId = Number(body.priestId);
  if (!Number.isInteger(priestId))
    return NextResponse.json({ error: "priestId is required" }, { status: 400 });
  try {
    const assignment = await assignPriest(id, priestId, user.name);
    return NextResponse.json({ assignment });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

import { NextRequest, NextResponse } from "next/server";
import { listNotifications } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/notifications?booking_id=<id>
// Full notification history (the mock WhatsApp outbox), newest first.
export async function GET(req: NextRequest) {
  const denied = await adminGuard();
  if (denied) return denied;
  const bookingId = req.nextUrl.searchParams.get("booking_id") ?? undefined;
  return NextResponse.json({ notifications: await listNotifications(bookingId) });
}

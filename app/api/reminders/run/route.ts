import { NextResponse } from "next/server";
import { runDueReminders } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/reminders/run -> admin "Send reminders now" button (same
// idempotent logic the daily cron uses).
export async function POST() {
  const denied = await adminGuard();
  if (denied) return denied;
  const reminded = await runDueReminders();
  return NextResponse.json({
    ok: true,
    reminded: reminded.map((b) => b.id),
    count: reminded.length,
  });
}

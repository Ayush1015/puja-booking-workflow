import { NextResponse } from "next/server";
import { runDueReminders } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/cron/reminders
// Vercel Cron calls this once a day (see vercel.json) to WhatsApp the 24h
// reminder for every puja scheduled tomorrow. Idempotent per booking.
// Authorized by Vercel's CRON_SECRET bearer header, or a signed-in admin
// hitting it manually.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const bearer = req.headers.get("authorization");
  if (secret && bearer === `Bearer ${secret}`) {
    // Vercel cron call
  } else {
    const user = await getSessionUser();
    if (!user || user.role !== "admin")
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const reminded = await runDueReminders();
  return NextResponse.json({
    ok: true,
    reminded: reminded.map((b) => b.id),
    count: reminded.length,
  });
}

import { NextResponse } from "next/server";
import { getStats } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/stats -> totals for the dashboard stat cards
export async function GET() {
  const denied = await adminGuard();
  if (denied) return denied;
  return NextResponse.json(await getStats());
}

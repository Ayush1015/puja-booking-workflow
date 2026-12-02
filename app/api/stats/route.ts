import { NextResponse } from "next/server";
import { getStats } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/stats -> totals for the dashboard stat cards
export async function GET() {
  return NextResponse.json(await getStats());
}

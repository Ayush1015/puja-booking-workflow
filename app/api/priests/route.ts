import { NextResponse } from "next/server";
import { listPriests } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/priests -> the priest roster (for the assign dropdown)
export async function GET() {
  const denied = await adminGuard();
  if (denied) return denied;
  return NextResponse.json({ priests: await listPriests() });
}

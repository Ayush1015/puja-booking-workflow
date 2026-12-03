import { NextResponse } from "next/server";
import { listChangeRequests } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/requests?status=pending -> devotee change requests (admin)
export async function GET(req: Request) {
  const denied = await adminGuard();
  if (denied) return denied;
  const status = new URL(req.url).searchParams.get("status");
  const requests = await listChangeRequests(
    status === "pending" || status === "approved" || status === "rejected"
      ? status
      : undefined
  );
  return NextResponse.json({ requests });
}

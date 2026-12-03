import { NextRequest, NextResponse } from "next/server";
import { verifyOtp, WorkflowError } from "@/lib/db";
import { sessionFor, SESSION_COOKIE } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/auth/otp/verify  { identifier, code }
// Checks the one-time code and sets the session cookie.
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  try {
    const user = await verifyOtp(
      String(body.identifier ?? ""),
      String(body.code ?? "")
    );
    const { user: session, cookie } = sessionFor(user);
    const res = NextResponse.json({ user: { name: session.name, role: session.role } });
    res.cookies.set(SESSION_COOKIE, cookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 7 * 24 * 3600,
    });
    return res;
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

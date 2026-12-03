import { NextRequest, NextResponse } from "next/server";
import { createUserAccount, rateLimitRetryAfter, WorkflowError } from "@/lib/db";
import { sessionFor, SESSION_COOKIE } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/auth/signup  { name, email, phone, password }
// Self-service devotee registration; signs the new account in immediately.
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  // 5 signups per email per hour.
  const email = String(body.email ?? "").trim().toLowerCase();
  if (email) {
    const retryAfter = await rateLimitRetryAfter(`signup:${email}`, 5, 3600);
    if (retryAfter > 0)
      return NextResponse.json(
        { error: `Too many signup attempts. Please try again in ${Math.ceil(retryAfter / 60)} minute(s).` },
        { status: 429 }
      );
  }

  try {
    const user = await createUserAccount({
      name: String(body.name ?? ""),
      email: String(body.email ?? ""),
      phone: String(body.phone ?? ""),
      password: String(body.password ?? ""),
    });
    const { user: session, cookie } = sessionFor(user);
    const res = NextResponse.json(
      { user: { name: session.name, role: session.role } },
      { status: 201 }
    );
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

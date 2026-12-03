import { NextRequest, NextResponse } from "next/server";
import { login, SESSION_COOKIE } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/auth/login  { username, password }
// Verifies credentials and sets the signed session cookie.
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const username = String(body.username ?? "");
  const password = String(body.password ?? "");

  const result = await login(username, password);
  if (!result) {
    return NextResponse.json(
      { error: "Wrong username or password" },
      { status: 401 }
    );
  }
  const res = NextResponse.json({ user: { name: result.user.name, role: result.user.role } });
  res.cookies.set(SESSION_COOKIE, result.cookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  return res;
}

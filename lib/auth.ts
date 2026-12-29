import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SessionUser, User, UserRole } from "./types";
import { WorkflowError, getUserByIdentifier } from "./db.ts";
import { verifyPassword } from "./password.ts";

// Sessions: a signed, http-only cookie. The payload is JSON
// { sub, name, role, phone, exp } and the signature is HMAC-SHA256 with
// AUTH_SECRET, so the server stays stateless (no session table needed).
export const SESSION_COOKIE = "as_session";
const SESSION_DAYS = 7;

function secret(): string {
  const configured = process.env.AUTH_SECRET;
  if (configured && configured.length >= 16) return configured;
  // Local development only: a fixed key keeps `npm run dev` zero-config.
  // In production a missing or too-short secret is a hard error, not a
  // guessable default: anyone who knows the default can mint an admin session
  // cookie by hand.
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AUTH_SECRET must be set to a random string of at least 16 characters."
    );
  }
  return "local-dev-only-secret";
}

function hmac(value: string): string {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

function encodeSession(user: SessionUser): string {
  const payload = Buffer.from(JSON.stringify(user), "utf8").toString(
    "base64url"
  );
  return `${payload}.${hmac(payload)}`;
}

function decodeSession(value: string | undefined): SessionUser | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  const expect = hmac(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const user = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as SessionUser;
    if (!user.sub || !user.role || user.exp < Date.now()) return null;
    return user;
  } catch {
    return null;
  }
}

/** The signed-in user for this request, or null. Server components/actions. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return decodeSession(store.get(SESSION_COOKIE)?.value);
}

/** Build the session payload + cookie for an authenticated user row. */
export function sessionFor(row: User): { user: SessionUser; cookie: string } {
  const user: SessionUser = {
    sub: row.username,
    name: row.name,
    role: row.role,
    phone: row.phone,
    exp: Date.now() + SESSION_DAYS * 24 * 3600_000,
  };
  return { user, cookie: encodeSession(user) };
}

/**
 * Verify credentials and return the cookie value to set, or null. The
 * identifier can be the username, the account email, or the phone number.
 */
export async function login(
  identifier: string,
  password: string
): Promise<{ user: SessionUser; cookie: string } | null> {
  const row: User | null = await getUserByIdentifier(identifier);
  if (!row || !verifyPassword(password, row.password_hash)) return null;
  return sessionFor(row);
}

/** Where each role lands after login. */
export function homeFor(role: UserRole): string {
  return role === "admin" ? "/" : "/my";
}

/** Guard for admin-only API routes: 401 signed out, 403 wrong role. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new WorkflowError(401, "Sign in required");
  if (user.role !== "admin")
    throw new WorkflowError(403, "This area is for the Aaradhya Setu team");
  return user;
}

/**
 * One-liner for admin API routes: returns the error response to send back,
 * or null when the caller is a signed-in admin.
 *   const denied = await adminGuard();
 *   if (denied) return denied;
 */
export async function adminGuard(): Promise<NextResponse | null> {
  const user = await getSessionUser();
  if (!user)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (user.role !== "admin")
    return NextResponse.json(
      { error: "This area is for the Aaradhya Setu team" },
      { status: 403 }
    );
  return null;
}

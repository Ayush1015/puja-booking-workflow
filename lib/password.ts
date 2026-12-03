import crypto from "crypto";

// Password hashing: scrypt (built into Node, no native dependency) with a
// per-user random salt. Stored as "scrypt$<salt>$<hash>" (hex). Kept in its
// own module so both the auth layer and the database seed can use it without
// importing each other.
const KEY_LEN = 32;

export function hashPassword(password: string, salt?: string): string {
  const useSalt = salt ?? crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, useSalt, KEY_LEN).toString("hex");
  return `scrypt$${useSalt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, expected] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, KEY_LEN);
  const want = Buffer.from(expected, "hex");
  return actual.length === want.length && crypto.timingSafeEqual(actual, want);
}

import { test } from "node:test";
import assert from "node:assert/strict";

// Same throwaway in-memory database pattern as db.test.ts.
process.env.AARADHYA_DB_URL = ":memory:";
const db = await import("../lib/db.ts");
const { rateLimitRetryAfter } = db;
const email = await import("../lib/notify-email.ts");
const { emailAllowlist, sendEmail } = email;

test("EMAIL_ALLOWLIST parses a comma-separated list, lowercased", () => {
  process.env.EMAIL_ALLOWLIST = " Owner@Example.com , second@example.org ,";
  assert.deepEqual(emailAllowlist(), ["owner@example.com", "second@example.org"]);
  process.env.EMAIL_ALLOWLIST = "";
  assert.deepEqual(emailAllowlist(), []);
  delete process.env.EMAIL_ALLOWLIST;
});

test("recipients outside the allowlist stay on the mock log even when Brevo is configured", async () => {
  process.env.BREVO_API_KEY = "test-key";
  process.env.EMAIL_FROM = "owner@example.com";
  process.env.EMAIL_ALLOWLIST = "owner@example.com";
  const res = await sendEmail({
    to: "visitor@example.net",
    subject: "Booking Confirmed",
    text: "Namaste!",
  });
  assert.equal(res.channel, "email-mock");
  delete process.env.BREVO_API_KEY;
  delete process.env.EMAIL_FROM;
  delete process.env.EMAIL_ALLOWLIST;
});

test("rate limiter allows up to the limit, then blocks until the window resets", async () => {
  for (let i = 0; i < 5; i++) {
    assert.equal(await rateLimitRetryAfter("otp:test@example.com", 5, 600), 0);
  }
  const blocked = await rateLimitRetryAfter("otp:test@example.com", 5, 600);
  assert.ok(blocked > 0 && blocked <= 600);
  // a different identifier has its own bucket
  assert.equal(await rateLimitRetryAfter("otp:other@example.com", 5, 600), 0);
});

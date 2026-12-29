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

test("with no allowlist set, any recipient gets real email (Brevo preferred)", async () => {
  process.env.BREVO_API_KEY = "test-key";
  process.env.EMAIL_FROM = "owner@example.com";
  delete process.env.EMAIL_ALLOWLIST;
  delete process.env.RESEND_API_KEY;
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: unknown) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ messageId: "<x@brevo>" }), { status: 201 });
  }) as typeof fetch;
  try {
    const res = await sendEmail({
      to: "devotee@example.net",
      subject: "Puja Started",
      text: "Namaste!",
    });
    assert.equal(res.channel, "email");
    assert.equal(calls.length, 1);
    assert.match(calls[0], /api\.brevo\.com/);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
  }
});

test("the daily cap stops sending instead of running up the provider bill", async () => {
  process.env.BREVO_API_KEY = "test-key";
  process.env.EMAIL_FROM = "owner@example.com";
  process.env.EMAIL_DAILY_CAP = "2"; // one slot was already used by the test above
  delete process.env.EMAIL_ALLOWLIST;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: 201 })) as typeof fetch;
  try {
    const first = await sendEmail({ to: "cap-one@example.net", subject: "s", text: "t" });
    const second = await sendEmail({ to: "cap-two@example.net", subject: "s", text: "t" });
    assert.equal(first.channel, "email");
    assert.equal(second.channel, "email-throttled");
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.EMAIL_DAILY_CAP;
  }
});

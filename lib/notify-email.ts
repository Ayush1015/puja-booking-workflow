import type { EmailLogEntry } from "./db.ts";
import { logEmail, rateLimitRetryAfter } from "./db.ts";

// Email delivery. Booking notifications and login OTPs are emailed through a
// free transactional provider when configured. Brevo is tried first: a
// verified sender address there can mail any recipient, while Resend without
// a verified domain can only mail the account owner. Both are free, no card:
//   RESEND_API_KEY  - API key from resend.com (100 emails/day free)
//   RESEND_FROM     - sender for Resend; without a verified domain use the
//                     default onboarding@resend.dev, which Resend allows to
//                     send to the account owner's own address
//   BREVO_API_KEY   - API key from brevo.com (300 emails/day free)
//   EMAIL_FROM      - sender address verified in Brevo (a Gmail works)
//   EMAIL_ALLOWLIST - comma-separated recipient addresses allowed to receive
//                     real email. The demo runs with public credentials, so
//                     live sends are restricted to the project owner's own
//                     address; every other recipient stays on the mock log.
// Without those env vars every email is logged with channel "email-mock"
// and shows up in the admin outbox, so the whole flow demos offline.

function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

function brevoConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
}

export function emailConfigured(): boolean {
  return resendConfigured() || brevoConfigured();
}

/** Recipients allowed to get real email, from EMAIL_ALLOWLIST. */
export function emailAllowlist(): string[] {
  return (process.env.EMAIL_ALLOWLIST ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export type EmailChannel = "email" | "email-mock" | "email-failed" | "email-throttled";

/** Hard daily ceiling so a public demo cannot be used to send spam. */
export function emailDailyCap(): number {
  const n = Number(process.env.EMAIL_DAILY_CAP ?? "100");
  return Number.isFinite(n) && n > 0 ? n : 100;
}

type ProviderResult = {
  ok: boolean;
  status: number;
  error: string;
  provider: string;
};

async function sendViaResend(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<ProviderResult> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY!}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM ?? "Aaradhya Setu <onboarding@resend.dev>",
      to: [input.to],
      subject: input.subject,
      text: input.text,
    }),
  });
  return {
    ok: res.ok,
    status: res.status,
    error: res.ok ? "" : await res.text(),
    provider: "Resend",
  };
}

async function sendViaBrevo(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<ProviderResult> {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY!,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: process.env.EMAIL_FROM!, name: "Aaradhya Setu" },
      to: [{ email: input.to }],
      subject: input.subject,
      textContent: input.text,
    }),
  });
  return {
    ok: res.ok,
    status: res.status,
    error: res.ok ? "" : await res.text(),
    provider: "Brevo",
  };
}

/**
 * Send (or mock-send) an email and record it in the email log. Never throws:
 * email must never break the booking workflow.
 *
 * Order of decisions:
 *   1. no provider configured            -> email-mock (the demo default)
 *   2. EMAIL_ALLOWLIST set and not a hit -> email-mock (a demo safety switch)
 *   3. per-recipient or daily cap hit    -> email-throttled
 *   4. otherwise                         -> real send, email / email-failed
 */
export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  bookingId?: string | null;
}): Promise<{ channel: EmailChannel; entry?: EmailLogEntry }> {
  const bookingId = input.bookingId ?? null;
  const to = input.to.trim().toLowerCase();

  const mock = async (channel: EmailChannel) => {
    const id = await logEmail({
      bookingId,
      recipient: input.to,
      subject: input.subject,
      message: input.text,
      channel,
    });
    return {
      channel,
      entry: {
        id,
        booking_id: bookingId,
        recipient: input.to,
        subject: input.subject,
        message: input.text,
        channel,
        created_at: new Date().toISOString(),
      },
    };
  };

  if (!emailConfigured()) return mock("email-mock");

  const allow = emailAllowlist();
  if (allow.length > 0 && !allow.includes(to)) return mock("email-mock");

  // Two caps: one address cannot be flooded, and the account cannot exceed
  // the provider's free daily quota.
  const perRecipient = await rateLimitRetryAfter(`email:to:${to}`, 5, 3600);
  const perDay = await rateLimitRetryAfter(
    `email:day:${new Date().toISOString().slice(0, 10)}`,
    emailDailyCap(),
    86400
  );
  if (perRecipient > 0 || perDay > 0) return mock("email-throttled");

  try {
    const res = brevoConfigured()
      ? await sendViaBrevo(input)
      : await sendViaResend(input);
    const channel: EmailChannel = res.ok ? "email" : "email-failed";
    if (!res.ok) {
      console.error(`[email] ${res.provider} ${res.status}: ${res.error.slice(0, 200)}`);
    }
    await logEmail({ bookingId, recipient: input.to, subject: input.subject, message: input.text, channel });
    return { channel };
  } catch (err) {
    console.error(`[email] send failed: ${err instanceof Error ? err.message : String(err)}`);
    await logEmail({ bookingId, recipient: input.to, subject: input.subject, message: input.text, channel: "email-failed" });
    return { channel: "email-failed" };
  }
}

/** Subject line for a booking's status-change email companion. */
export function emailSubjectFor(bookingId: string, status: string): string {
  return `${status}: your puja booking ${bookingId} - Aaradhya Setu`;
}

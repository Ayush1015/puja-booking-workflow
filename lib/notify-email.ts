import type { EmailLogEntry } from "./db.ts";
import { logEmail } from "./db.ts";

// Email delivery. Booking notifications and login OTPs are emailed through a
// free transactional provider when configured. Resend is tried first, then
// Brevo; both have free tiers that need no card:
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

export type EmailChannel = "email" | "email-mock" | "email-failed";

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
 */
export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  bookingId?: string | null;
}): Promise<{ channel: EmailChannel; entry?: EmailLogEntry }> {
  const bookingId = input.bookingId ?? null;

  // Live sends only to allowlisted recipients; everyone else stays mocked
  // even when a provider is configured.
  const maySendLive =
    emailConfigured() && emailAllowlist().includes(input.to.toLowerCase());

  if (!maySendLive) {
    const id = await logEmail({
      bookingId,
      recipient: input.to,
      subject: input.subject,
      message: input.text,
      channel: "email-mock",
    });
    return { channel: "email-mock", entry: { id, booking_id: bookingId, recipient: input.to, subject: input.subject, message: input.text, channel: "email-mock", created_at: new Date().toISOString() } };
  }

  try {
    const res = resendConfigured()
      ? await sendViaResend(input)
      : await sendViaBrevo(input);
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

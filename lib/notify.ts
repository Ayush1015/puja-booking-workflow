import type { Client } from "@libsql/client";
import type { Notification } from "./types";
import {
  sendOtp,
  sendTemplate,
  sendText,
  whatsappConfigured,
  whatsappTextAllowed,
  withinCustomerWindow,
} from "./whatsapp.ts";

// Delivery layer for notifications. The workflow always writes the
// notification row first (inside the same transaction as the status change),
// then deliver() tries to actually send it:
//
//   channel "whatsapp-mock"    - no Meta credentials configured (demo default)
//   channel "whatsapp"         - Meta accepted the message; the wamid is stored
//                                and the webhook later stamps delivered/read
//   channel "whatsapp-failed"  - credentials set but Meta rejected the send
//
// Business-initiated messages must be approved templates, so the default path
// is the `booking_status_update` template. Free-form text is only used when
// the devotee wrote to us in the last 24 hours (Meta's customer service
// window), which the WhatsApp webhook records. See lib/whatsapp.ts for the
// environment variables and docs/GOING-LIVE.md for the setup steps.

export { whatsappConfigured };

/** Parse the JSON array of template parameters stored with the row. */
function storedParams(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.map((v) => String(v));
  } catch {
    return null;
  }
}

/**
 * Attempt delivery for a stored notification and stamp the outcome onto it.
 * Never throws: a WhatsApp outage must not break the workflow.
 */
export async function deliver(
  db: Client,
  notification: Notification
): Promise<Notification> {
  // Email companion: if the devotee's account has an email, they also get
  // every status message by email (real via Brevo/Resend when configured,
  // logged as "email-mock" otherwise). Dynamic imports avoid a module cycle
  // with db.ts, which imports this file.
  try {
    const { getUserByPhone } = await import("./db.ts");
    const { sendEmail, emailSubjectFor } = await import("./notify-email.ts");
    const account = await getUserByPhone(notification.recipient_phone);
    if (account?.email) {
      await sendEmail({
        to: account.email,
        subject: emailSubjectFor(notification.booking_id, notification.status),
        text: notification.message,
        bookingId: notification.booking_id,
      });
    }
  } catch (err) {
    console.error(`[notify] email companion failed for ${notification.booking_id}:`, err);
  }

  if (!whatsappConfigured()) return notification; // stays "whatsapp-mock"

  const { lastInboundAt, updateNotificationDelivery } = await import("./db.ts");

  // Free-form text is only legal inside the 24-hour window after the devotee
  // wrote to us; everywhere else the approved template is the only path.
  const params = storedParams(notification.template_params);
  const inbound = await lastInboundAt(notification.recipient_phone).catch(() => null);
  const useText = whatsappTextAllowed() && withinCustomerWindow(inbound);

  const result =
    useText || !params
      ? await sendText(notification.recipient_phone, notification.message)
      : await sendTemplate(notification.recipient_phone, params);

  const channel = result.ok ? "whatsapp" : "whatsapp-failed";
  if (!result.ok) {
    console.error(
      `[notify] WhatsApp send failed for ${notification.booking_id}: ${result.error}`
    );
  }
  await updateNotificationDelivery(
    notification.id,
    channel,
    result.messageId,
    result.ok ? "accepted" : "failed"
  );
  return {
    ...notification,
    channel,
    wa_message_id: result.messageId,
    wa_status: result.ok ? "accepted" : "failed",
  };
}

/** Send a login OTP over WhatsApp. Returns true when Meta accepted it. */
export async function deliverOtpWhatsApp(
  phone: string,
  code: string
): Promise<boolean> {
  if (!whatsappConfigured()) return false;
  const result = await sendOtp(phone, code);
  if (!result.ok) {
    console.error(`[notify] OTP WhatsApp send failed: ${result.error}`);
  }
  return result.ok;
}

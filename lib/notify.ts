import type { Client } from "@libsql/client";
import type { Notification } from "./types";

// Delivery layer for notifications. The workflow always writes the
// notification row first (inside the same transaction as the status change),
// then deliver() tries to actually send it:
//
//   channel "whatsapp-mock"    - no Meta credentials configured (demo default)
//   channel "whatsapp"         - really sent via the Meta WhatsApp Cloud API
//   channel "whatsapp-failed"  - credentials set but Meta rejected the send
//
// Real sending needs two env vars (see README "Going live with real
// WhatsApp"): WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID. Meta's free
// test number can only message recipients verified in the Meta app dashboard.

const GRAPH_VERSION = process.env.WHATSAPP_API_VERSION ?? "v21.0";

export function whatsappConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
}

/** Meta wants digits only, with country code: "+91 98301 12233" -> "919830112233". */
function toMetaPhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

async function sendWhatsApp(
  phone: string,
  message: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toMetaPhone(phone),
        type: "text",
        text: { body: message },
      }),
    });
    if (res.ok) return { ok: true };
    const body = await res.text();
    return { ok: false, error: `Meta API ${res.status}: ${body.slice(0, 200)}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Attempt delivery for a stored notification and stamp the outcome onto its
 * channel. Never throws: a WhatsApp outage must not break the workflow.
 * Returns the notification with its final channel.
 */
export async function deliver(
  db: Client,
  notification: Notification
): Promise<Notification> {
  if (!whatsappConfigured()) return notification; // stays "whatsapp-mock"

  const result = await sendWhatsApp(notification.recipient_phone, notification.message);
  const channel = result.ok ? "whatsapp" : "whatsapp-failed";
  if (!result.ok) {
    console.error(`[notify] WhatsApp send failed for ${notification.booking_id}: ${result.error}`);
  }
  await db.execute({
    sql: "UPDATE notifications SET channel = ? WHERE id = ?",
    args: [channel, notification.id],
  });
  return { ...notification, channel };
}

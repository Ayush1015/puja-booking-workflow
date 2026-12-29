import crypto from "crypto";

// Meta WhatsApp Cloud API client.
//
// Meta accepts two kinds of message:
//   - template : an approved message from WhatsApp Manager. Required for
//                anything the business starts, which is every booking
//                notification, because free-form text is only allowed inside
//                a 24-hour window that opens when the devotee messages us.
//   - text     : free-form, valid only inside that 24-hour window.
//
// Configuration (all optional; without the first two nothing is sent):
//   WHATSAPP_ACCESS_TOKEN     Cloud API token (permanent, from a system user)
//   WHATSAPP_PHONE_NUMBER_ID  the WhatsApp Business number's id
//   WHATSAPP_API_VERSION      Graph API version, default v21.0
//   WHATSAPP_TEMPLATE_NAME    approved utility template, default booking_status_update
//   WHATSAPP_TEMPLATE_LANG    template language code, default en
//   WHATSAPP_TEMPLATE_OTP     approved authentication template for login codes
//   WHATSAPP_APP_SECRET       Meta app secret, verifies webhook deliveries
//   WHATSAPP_VERIFY_TOKEN     a string you choose, used for the webhook handshake
//   WHATSAPP_ALLOW_TEXT       "true" to also use free-form text (dev only)
//
// Every send returns the message id (wamid) Meta assigns. The webhook in
// app/api/webhooks/whatsapp/route.ts uses it to stamp delivered/read/failed
// onto the notification row, so the outbox shows what actually happened.

export interface WhatsAppConfig {
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
  templateName: string;
  templateLang: string;
  otpTemplate: string | null;
}

export function whatsappConfig(): WhatsAppConfig | null {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!accessToken || !phoneNumberId) return null;
  return {
    accessToken,
    phoneNumberId,
    apiVersion: process.env.WHATSAPP_API_VERSION ?? "v21.0",
    templateName: process.env.WHATSAPP_TEMPLATE_NAME ?? "booking_status_update",
    templateLang: process.env.WHATSAPP_TEMPLATE_LANG ?? "en",
    otpTemplate: process.env.WHATSAPP_TEMPLATE_OTP ?? null,
  };
}

export function whatsappConfigured(): boolean {
  return whatsappConfig() !== null;
}

/** Free-form text is off unless explicitly enabled (test numbers only). */
export function whatsappTextAllowed(): boolean {
  return process.env.WHATSAPP_ALLOW_TEXT === "true";
}

/** Meta wants digits only, with country code: "+91 98301 12233" -> "919830112233". */
export function toMetaPhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

const WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * True when the devotee wrote to us in the last 24 hours, which is the only
 * time Meta lets a business send free-form text instead of a template.
 */
export function withinCustomerWindow(
  lastInboundAt: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!lastInboundAt) return false;
  const t = Date.parse(lastInboundAt);
  if (Number.isNaN(t)) return false;
  const age = nowMs - t;
  return age >= 0 && age < WINDOW_MS;
}

/** Template parameters cannot carry newlines and are capped by Meta. */
export function cleanTemplateParam(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 900);
}

export interface TemplateInput {
  to: string;
  templateName: string;
  language: string;
  params: string[];
}

/** The exact JSON body Meta expects for a template message. */
export function buildTemplatePayload(input: TemplateInput): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toMetaPhone(input.to),
    type: "template",
    template: {
      name: input.templateName,
      language: { code: input.language },
      components: [
        {
          type: "body",
          parameters: input.params.map((text) => ({
            type: "text",
            text: cleanTemplateParam(text),
          })),
        },
      ],
    },
  };
}

export function buildTextPayload(input: {
  to: string;
  text: string;
}): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toMetaPhone(input.to),
    type: "text",
    text: { body: input.text },
  };
}

export interface SendResult {
  ok: boolean;
  messageId: string | null;
  error: string;
}

const FAILED = (error: string): SendResult => ({ ok: false, messageId: null, error });

/** POST one message to the Cloud API. Never throws. */
export async function sendPayload(
  payload: Record<string, unknown>
): Promise<SendResult> {
  const cfg = whatsappConfig();
  if (!cfg) return FAILED("WhatsApp is not configured");
  const url = `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const body = await res.text();
    if (!res.ok) return FAILED(`Meta API ${res.status}: ${body.slice(0, 200)}`);
    let messageId: string | null = null;
    try {
      const parsed = JSON.parse(body) as { messages?: { id?: string }[] };
      messageId = parsed.messages?.[0]?.id ?? null;
    } catch {
      messageId = null;
    }
    return { ok: true, messageId, error: "" };
  } catch (err) {
    return FAILED(err instanceof Error ? err.message : String(err));
  }
}

/** Send an approved template with positional body parameters. */
export async function sendTemplate(
  to: string,
  params: string[],
  opts: { templateName?: string; language?: string } = {}
): Promise<SendResult> {
  const cfg = whatsappConfig();
  if (!cfg) return FAILED("WhatsApp is not configured");
  return sendPayload(
    buildTemplatePayload({
      to,
      templateName: opts.templateName ?? cfg.templateName,
      language: opts.language ?? cfg.templateLang,
      params,
    })
  );
}

/** Send free-form text. Only valid inside the 24-hour customer window. */
export async function sendText(to: string, text: string): Promise<SendResult> {
  return sendPayload(buildTextPayload({ to, text }));
}

/** Login codes: an authentication template when one is configured, else text. */
export async function sendOtp(phone: string, code: string): Promise<SendResult> {
  const cfg = whatsappConfig();
  if (!cfg) return FAILED("WhatsApp is not configured");
  if (cfg.otpTemplate) {
    return sendTemplate(phone, [code], { templateName: cfg.otpTemplate });
  }
  return sendText(phone, `Your Aaradhya Setu login code is ${code}. It expires in 10 minutes.`);
}

/**
 * Verify Meta's X-Hub-Signature-256 header: HMAC-SHA256 of the raw request
 * body with the app secret. Without WHATSAPP_APP_SECRET the webhook refuses
 * everything rather than trusting unauthenticated input.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !signatureHeader) return false;
  const expected = `sha256=${crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex")}`;
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

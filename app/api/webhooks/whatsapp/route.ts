import { NextResponse } from "next/server";
import { recordInboundMessage, updateDeliveryByMessageId } from "@/lib/db";
import { verifyWebhookSignature } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Meta WhatsApp Cloud API webhook.
//
// GET  - the handshake Meta runs when you save the callback URL. It echoes
//        hub.challenge only when hub.verify_token matches WHATSAPP_VERIFY_TOKEN.
// POST - delivery receipts and inbound messages, signed with the app secret in
//        X-Hub-Signature-256. Receipts (sent/delivered/read/failed) are stamped
//        onto the notification row by the wamid we stored when we sent it, so
//        the outbox shows what actually happened instead of guessing. An
//        inbound message from a devotee opens Meta's 24-hour reply window,
//        which is the only time free-form text is allowed.

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge") ?? "";
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (mode === "subscribe" && expected && token === expected) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  return NextResponse.json({ error: "verification failed" }, { status: 403 });
}

interface MetaStatus {
  id?: string;
  status?: string;
  recipient_id?: string;
}
interface MetaMessage {
  from?: string;
  id?: string;
  timestamp?: string;
  type?: string;
}
interface MetaChange {
  value?: { statuses?: MetaStatus[]; messages?: MetaMessage[] };
}

export async function POST(req: Request) {
  // The signature covers the raw bytes, so read them before parsing.
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }

  let payload: { entry?: { changes?: MetaChange[] }[] };
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  let receipts = 0;
  let inbound = 0;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const status of change.value?.statuses ?? []) {
        if (!status.id || !status.status) continue;
        await updateDeliveryByMessageId(status.id, status.status);
        receipts++;
      }
      for (const message of change.value?.messages ?? []) {
        if (!message.from) continue;
        const at = message.timestamp
          ? new Date(Number(message.timestamp) * 1000).toISOString()
          : new Date().toISOString();
        await recordInboundMessage(`+${message.from.replace(/\D/g, "")}`, at);
        inbound++;
      }
    }
  }

  // Meta retries anything that is not a 200, so always acknowledge once the
  // payload is verified and stored.
  return NextResponse.json({ ok: true, receipts, inbound });
}

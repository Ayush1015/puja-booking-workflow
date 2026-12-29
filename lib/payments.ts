import crypto from "crypto";
import type { Booking } from "./types";

// Payment gateway layer, mirroring lib/notify.ts: the app always writes a
// payment row first; the gateway call is the only network step.
//
//   gateway "razorpay"          - a real order created via the Razorpay API
//                                 (works with free TEST keys: no money moves
//                                 in test mode)
//   gateway "razorpay-test-sim" - no keys configured: the checkout UI runs a
//                                 clearly-labelled simulated UPI payment
//
// Real orders need RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET (test keys from the
// Razorpay dashboard are free and need no KYC). Without them the demo falls
// back to the simulator so the flow is always demoable.

export function razorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

/**
 * Which mode the checkout is in, decided by the key itself - Razorpay test
 * keys start with rzp_test_, live keys with rzp_live_. The UI says which one
 * is running instead of claiming "test" forever.
 */
export function paymentMode(): "live" | "test" | "sim" {
  if (!razorpayConfigured()) return "sim";
  return process.env.RAZORPAY_KEY_ID!.startsWith("rzp_live_") ? "live" : "test";
}

export interface GatewayOrder {
  gateway: "razorpay" | "razorpay-test-sim";
  orderId: string;
  keyId: string | null; // publishable key for checkout.js; null in sim mode
  amountPaise: number;
}

/** Create a gateway order for a booking (real Razorpay order when configured). */
export async function createGatewayOrder(
  booking: Booking
): Promise<GatewayOrder> {
  const amountPaise = booking.amount * 100;

  if (!razorpayConfigured()) {
    return {
      gateway: "razorpay-test-sim",
      orderId: `order_sim_${crypto.randomBytes(8).toString("hex")}`,
      keyId: null,
      amountPaise,
    };
  }

  const auth = Buffer.from(
    `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
  ).toString("base64");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: booking.id,
      notes: { puja: booking.puja_name, devotee: booking.devotee_name },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Razorpay API ${res.status}: ${body.slice(0, 200)}`);
  }
  const order = (await res.json()) as { id: string };
  return {
    gateway: "razorpay",
    orderId: order.id,
    keyId: process.env.RAZORPAY_KEY_ID!,
    amountPaise,
  };
}

/**
 * Verify the checkout callback signature for a real Razorpay payment:
 * HMAC-SHA256 of "order_id|payment_id" with the key secret. In sim mode the
 * client-generated id is trusted (it buys nothing real).
 */
export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  const expect = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expect);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function basicAuth(): string {
  return Buffer.from(
    `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
  ).toString("base64");
}

export interface GatewayPayment {
  id: string;
  status: string; // created | authorized | captured | refunded | failed
  amount: number; // paise
  currency: string;
  order_id: string | null;
  method: string | null;
}

/**
 * Read a payment back from Razorpay. The webhook and the browser callback both
 * go through this, so a booking is only marked paid when Razorpay itself says
 * the money was captured for the right amount.
 */
export async function fetchGatewayPayment(
  paymentId: string
): Promise<GatewayPayment | null> {
  if (!razorpayConfigured()) return null;
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    { headers: { Authorization: `Basic ${basicAuth()}` } }
  );
  if (!res.ok) {
    console.error(`[payments] Razorpay fetch ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return null;
  }
  const p = (await res.json()) as Record<string, unknown>;
  return {
    id: String(p.id ?? paymentId),
    status: String(p.status ?? ""),
    amount: Number(p.amount ?? 0),
    currency: String(p.currency ?? "INR"),
    order_id: p.order_id == null ? null : String(p.order_id),
    method: p.method == null ? null : String(p.method),
  };
}

/**
 * Verify Razorpay's webhook signature: HMAC-SHA256 of the raw request body
 * with the webhook secret from the dashboard. Without the secret the webhook
 * refuses everything rather than trusting unauthenticated input.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null
): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface RefundResult {
  refunded: boolean;
  refundId: string | null;
  reason: string;
}

/**
 * Refund a captured payment in full. Called when an admin approves a
 * cancellation of a paid booking, so the app keeps the promise its
 * cancellation message makes. Never throws: a failed refund is reported to
 * the admin and recorded in the audit log, it does not undo the cancellation.
 */
export async function refundPayment(
  paymentId: string,
  amountPaise: number
): Promise<RefundResult> {
  if (!razorpayConfigured())
    return { refunded: false, refundId: null, reason: "Razorpay keys are not configured" };
  try {
    const res = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ amount: amountPaise, speed: "normal" }),
      }
    );
    const body = await res.text();
    if (!res.ok)
      return { refunded: false, refundId: null, reason: `Razorpay ${res.status}: ${body.slice(0, 200)}` };
    const parsed = JSON.parse(body) as { id?: string };
    return { refunded: true, refundId: parsed.id ?? null, reason: "" };
  } catch (err) {
    return {
      refunded: false,
      refundId: null,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

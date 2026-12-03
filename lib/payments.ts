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

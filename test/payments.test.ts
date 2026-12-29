import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const p = await import("../lib/payments.ts");

test("payment mode follows the key prefix", () => {
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  assert.equal(p.paymentMode(), "sim");

  process.env.RAZORPAY_KEY_ID = "rzp_test_abc123";
  process.env.RAZORPAY_KEY_SECRET = "secret";
  assert.equal(p.paymentMode(), "test");

  process.env.RAZORPAY_KEY_ID = "rzp_live_abc123";
  assert.equal(p.paymentMode(), "live");

  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
});

test("checkout signatures are verified against the key secret", () => {
  process.env.RAZORPAY_KEY_SECRET = "key-secret-for-test";
  const orderId = "order_Qx7";
  const paymentId = "pay_Qx8";
  const good = crypto
    .createHmac("sha256", "key-secret-for-test")
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  assert.equal(p.verifyPaymentSignature(orderId, paymentId, good), true);
  assert.equal(p.verifyPaymentSignature(orderId, paymentId, "0".repeat(64)), false);
  const other = crypto
    .createHmac("sha256", "key-secret-for-test")
    .update(`${orderId}|pay_other`)
    .digest("hex");
  assert.equal(p.verifyPaymentSignature(orderId, paymentId, other), false);
  delete process.env.RAZORPAY_KEY_SECRET;
  assert.equal(p.verifyPaymentSignature(orderId, paymentId, good), false);
});

test("webhook signatures are verified over the raw body", () => {
  process.env.RAZORPAY_WEBHOOK_SECRET = "hook-secret";
  const raw = JSON.stringify({ event: "payment.captured", payload: {} });
  const good = crypto.createHmac("sha256", "hook-secret").update(raw).digest("hex");
  assert.equal(p.verifyWebhookSignature(raw, good), true);
  assert.equal(p.verifyWebhookSignature(raw, "deadbeef"), false);
  assert.equal(p.verifyWebhookSignature(raw, null), false);
  assert.equal(p.verifyWebhookSignature(raw.replace("captured", "failed"), good), false);
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal(p.verifyWebhookSignature(raw, good), false);
});

test("a refund without keys reports why instead of pretending", async () => {
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  const res = await p.refundPayment("pay_Qx8", 210000);
  assert.equal(res.refunded, false);
  assert.match(res.reason, /not configured/);
});

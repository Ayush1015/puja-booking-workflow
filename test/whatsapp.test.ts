import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const w = await import("../lib/whatsapp.ts");
const { templateParams } = await import("../lib/templates.ts");

test("phone numbers are normalised to digits with country code", () => {
  assert.equal(w.toMetaPhone("+91 98301 12233"), "919830112233");
  assert.equal(w.toMetaPhone("9830112233"), "9830112233");
});

test("free-form text is only allowed inside the 24-hour window", () => {
  const now = Date.parse("2026-12-29T10:00:00Z");
  assert.equal(w.withinCustomerWindow(null, now), false);
  assert.equal(w.withinCustomerWindow("2026-12-29T09:00:00Z", now), true);
  assert.equal(w.withinCustomerWindow("2026-12-28T10:00:01Z", now), true);
  assert.equal(w.withinCustomerWindow("2026-12-28T10:00:00Z", now), false);
  assert.equal(w.withinCustomerWindow("2026-12-30T09:00:00Z", now), false);
});

test("template payload matches the Cloud API shape", () => {
  const payload = w.buildTemplatePayload({
    to: "+91 98301 12233",
    templateName: "booking_status_update",
    language: "en",
    params: ["Sneha", "Rudrabhishek", "AS-2026-0001", "Puja Started", "Pandit ji is performing the rituals now."],
  }) as Record<string, any>;
  assert.equal(payload.messaging_product, "whatsapp");
  assert.equal(payload.to, "919830112233");
  assert.equal(payload.type, "template");
  assert.equal(payload.template.name, "booking_status_update");
  assert.equal(payload.template.language.code, "en");
  assert.equal(payload.template.components[0].type, "body");
  assert.equal(payload.template.components[0].parameters.length, 5);
  assert.deepEqual(payload.template.components[0].parameters[0], { type: "text", text: "Sneha" });
});

test("template parameters are stripped of newlines and capped", () => {
  assert.equal(w.cleanTemplateParam("  Namaste\n\nSneha  "), "Namaste Sneha");
  assert.equal(w.cleanTemplateParam("x".repeat(2000)).length, 900);
});

test("the five template parameters carry the booking facts every state needs", () => {
  const booking = {
    id: "AS-2026-0001",
    devotee_name: "Sneha",
    phone: "+919830112233",
    puja_name: "Rudrabhishek",
    booking_date: "2026-12-30",
    amount: 2100,
    status: "Video Available" as const,
    video_url: null,
    created_at: "",
    updated_at: "",
  };
  for (const kind of [
    "Booking Confirmed",
    "Puja Started",
    "Puja Completed",
    "Video Available",
  ] as const) {
    const params = templateParams({ ...booking, status: kind }, kind);
    assert.equal(params.length, 5);
    assert.equal(params[0], "Sneha");
    assert.equal(params[1], "Rudrabhishek");
    assert.equal(params[2], "AS-2026-0001");
    assert.equal(params[3], kind);
    assert.ok(params[4].length > 0);
  }
  const video = templateParams({ ...booking, status: "Video Available" }, "Video Available");
  assert.match(video[4], /\/video\/AS-2026-0001/);
});

test("nothing is sent without credentials", async () => {
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  assert.equal(w.whatsappConfigured(), false);
  const res = await w.sendTemplate("+919830112233", ["a", "b", "c", "d", "e"]);
  assert.equal(res.ok, false);
  assert.equal(res.messageId, null);
});

test("webhook signatures are verified with the app secret", () => {
  process.env.WHATSAPP_APP_SECRET = "app-secret-for-test";
  const body = JSON.stringify({ entry: [] });
  const good = `sha256=${crypto.createHmac("sha256", "app-secret-for-test").update(body).digest("hex")}`;
  assert.equal(w.verifyWebhookSignature(body, good), true);
  assert.equal(w.verifyWebhookSignature(body, "sha256=deadbeef"), false);
  assert.equal(w.verifyWebhookSignature(body, null), false);
  assert.equal(w.verifyWebhookSignature(body + " ", good), false);
  delete process.env.WHATSAPP_APP_SECRET;
  assert.equal(w.verifyWebhookSignature(body, good), false);
});

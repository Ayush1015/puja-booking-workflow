import { test } from "node:test";
import assert from "node:assert/strict";

process.env.AARADHYA_DB_URL = ":memory:";

// dynamic import of a TS module
const { hashPassword, verifyPassword } = await import("../lib/password.ts");
// dynamic import of a TS module
const db = await import("../lib/db.ts");
// dynamic import of a TS module
const { deliver } = await import("../lib/notify.ts");

test("password hashing round-trips and rejects wrong passwords", () => {
  const stored = hashPassword("puja123");
  assert.ok(stored.startsWith("scrypt$"));
  assert.ok(verifyPassword("puja123", stored));
  assert.ok(!verifyPassword("wrong", stored));
  // Same password, new salt -> different stored value.
  assert.notEqual(hashPassword("puja123"), stored);
});

test("demo accounts are seeded: one admin and per-devotee customers", async () => {
  const admin = await db.getUserByUsername("admin");
  assert.equal(admin?.role, "admin");
  assert.ok(verifyPassword("admin123", admin.password_hash));

  const sneha = await db.getUserByUsername("sneha");
  assert.equal(sneha?.role, "customer");
  assert.equal(sneha?.phone, "+919445667788");
  assert.ok(verifyPassword("puja123", sneha.password_hash));
});

test("the customer portal query returns only that phone's bookings", async () => {
  const mine = await db.listBookingsByPhone("+919445667788");
  assert.ok(mine.length > 0);
  assert.ok(mine.every((b: { phone: string }) => b.phone === "+919445667788"));
  assert.ok(mine.some((b: { id: string }) => b.id === "AS-2026-0004"));
});

test("delivery stays on the mock channel without WhatsApp credentials", async () => {
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  const notif = {
    id: 1,
    booking_id: "AS-2026-0001",
    status: "Booking Confirmed" as const,
    channel: "whatsapp-mock",
    recipient_phone: "+919830112233",
    message: "hello",
    created_at: new Date().toISOString(),
    template_params: null,
    wa_message_id: null,
    wa_status: null,
  };
  const realDb = await db.getDb();
  const out = await deliver(realDb, notif);
  assert.equal(out.channel, "whatsapp-mock");
});

import { test } from "node:test";
import assert from "node:assert/strict";

// Same throwaway in-memory database pattern as db.test.ts.
process.env.AARADHYA_DB_URL = ":memory:";
// dynamic import of a TS module
const db = await import("../lib/db.ts");
const {
  listPriests,
  assignPriest,
  getAssignment,
  startPayment,
  markPaymentPaid,
  getPayment,
  rateBooking,
  getRating,
  createChangeRequest,
  decideChangeRequest,
  listChangeRequests,
  getBooking,
  listAudit,
  getAnalytics,
  listBookingsForExport,
  listNotifications,
  WorkflowError,
} = db;
// dynamic import of a TS module
const payments = await import("../lib/payments.ts");

test("priests seed and can be assigned to a booking, with audit + notification", async () => {
  const priests = await listPriests();
  assert.equal(priests.length, 4);
  const booking = (await listBookingsForExport())[0];
  const assignment = await assignPriest(booking.id, priests[0].id, "admin");
  assert.equal(assignment.priest_id, priests[0].id);
  assert.equal((await getAssignment(booking.id))?.priest_name, priests[0].name);
  const audit = await listAudit();
  assert.ok(audit.some((a) => a.action === "assign-priest" && a.booking_id === booking.id));
  const notifs = await listNotifications(booking.id);
  assert.ok(notifs.some((n) => n.status === "Priest Assigned"));
});

test("simulated payment flow: order -> paid -> receipt data", async () => {
  const booking = (await listBookingsForExport())[1];
  const started = await startPayment(booking.id, payments.createGatewayOrder);
  assert.equal(started.payment.status, "created");
  assert.equal(started.reused, false);
  assert.equal(started.payment.gateway, "razorpay-test-sim");
  // Starting again reuses the open payment.
  const again = await startPayment(booking.id, payments.createGatewayOrder);
  assert.equal(again.reused, true);
  const paid = await markPaymentPaid(
    booking.id,
    { method: "upi", gatewayPaymentId: "pay_sim_test1" },
    "admin"
  );
  assert.equal(paid.status, "paid");
  assert.ok(paid.paid_at);
  assert.equal((await getPayment(booking.id))?.status, "paid");
  // Paying twice is refused.
  await assert.rejects(
    startPayment(booking.id, payments.createGatewayOrder),
    (e: Error) => e instanceof WorkflowError
  );
});

test("payment records an audit entry and a WhatsApp receipt", async () => {
  const booking = (await listBookingsForExport())[1];
  const audit = await listAudit();
  assert.ok(audit.some((a) => a.action === "payment" && a.booking_id === booking.id));
  const notifs = await listNotifications(booking.id);
  assert.ok(notifs.some((n) => n.status === "Payment Received"));
});

test("signature verification only accepts a correct HMAC", async () => {
  process.env.RAZORPAY_KEY_SECRET = "secret";
  assert.equal(payments.verifyPaymentSignature("order_1", "pay_1", "sig"), false);
  const crypto = await import("node:crypto");
  const sig = crypto
    .createHmac("sha256", "secret")
    .update("order_1|pay_1")
    .digest("hex");
  assert.equal(payments.verifyPaymentSignature("order_1", "pay_1", sig), true);
  delete process.env.RAZORPAY_KEY_SECRET;
});

test("rating saves once and validates the range", async () => {
  // Use a booking that is at the final workflow state.
  const done = (await listBookingsForExport()).find(
    (b: { status: string }) => b.status === "Video Available"
  );
  assert.ok(done, "seed data should include a completed booking");
  const r = await rateBooking(done.id, 5, "Beautiful puja!", "devotee");
  assert.equal(r.stars, 5);
  assert.equal((await getRating(done.id))?.comment, "Beautiful puja!");
  await assert.rejects(
    rateBooking(done.id, 4, null, "devotee"),
    (e: Error) => e instanceof WorkflowError
  );
  await assert.rejects(
    rateBooking(done.id, 0, null, "devotee"),
    (e: Error) => e instanceof WorkflowError
  );
  // A fresh booking cannot be rated yet.
  const fresh = (await listBookingsForExport()).find(
    (b: { status: string }) => b.status === "Booking Confirmed"
  );
  if (fresh) {
    await assert.rejects(
      rateBooking(fresh.id, 5, null, "devotee"),
      (e: Error) => e instanceof WorkflowError
    );
  }
});

test("reschedule request: pending -> approved moves the date and notifies", async () => {
  const rows = await listBookingsForExport();
  const booking = rows.find(
    (b: { id: string; status: string }) =>
      b.status === "Booking Confirmed" || b.status === "Puja Started"
  );
  assert.ok(booking, "seed data should include an upcoming booking");
  const req = await createChangeRequest(
    booking.id,
    "reschedule",
    { new_date: "2027-01-15", reason: "family function" },
    "devotee"
  );
  assert.equal(req.status, "pending");
  await decideChangeRequest(req.id, "approved", "admin");
  assert.equal((await getBooking(booking.id))?.booking_date, "2027-01-15");
  const notifs = await listNotifications(booking.id);
  assert.ok(notifs.some((n) => n.status === "Booking Rescheduled"));
  // A decided request cannot be decided again.
  await assert.rejects(
    decideChangeRequest(req.id, "rejected", "admin"),
    (e: Error) => e instanceof WorkflowError
  );
});

test("cancel request: pending -> approved cancels the booking", async () => {
  const rows = await listBookingsForExport();
  const booking = rows.find(
    (b: { id: string; status: string }) => b.status === "Puja Completed"
  );
  assert.ok(booking, "seed data should include a completed puja");
  const req = await createChangeRequest(
    booking.id,
    "cancel",
    { reason: null },
    "devotee"
  );
  await decideChangeRequest(req.id, "approved", "admin");
  assert.equal((await getBooking(booking.id))?.status, "Cancelled");
});

test("rejected request leaves the booking untouched", async () => {
  const rows = await listBookingsForExport();
  const booking = rows.find(
    (b: { id: string; status: string }) => b.status === "Booking Confirmed"
  );
  assert.ok(booking, "seed data should include a confirmed booking");
  const before = booking.booking_date;
  const req = await createChangeRequest(
    booking.id,
    "reschedule",
    { new_date: "2027-02-01" },
    "devotee"
  );
  await decideChangeRequest(req.id, "rejected", "admin");
  assert.equal((await getBooking(booking.id))?.booking_date, before);
  const reqs = await listChangeRequests();
  assert.ok(reqs.find((r) => r.id === req.id)?.status === "rejected");
});

test("a second pending request on the same booking is refused", async () => {
  const rows = await listBookingsForExport();
  const booking = rows.find(
    (b: { id: string; status: string }) => b.status === "Puja Started"
  );
  assert.ok(booking, "seed data should include a started puja");
  await createChangeRequest(booking.id, "cancel", {}, "devotee");
  await assert.rejects(
    createChangeRequest(booking.id, "cancel", {}, "devotee"),
    (e: Error) => e instanceof WorkflowError
  );
});

test("analytics returns per-status counts, revenue and ratings", async () => {
  const a = await getAnalytics();
  const total = Object.values(a.byStatus).reduce((s, n) => s + n, 0);
  assert.ok(total >= 8);
  assert.ok(Array.isArray(a.revenueByDay));
  assert.ok(Array.isArray(a.topPujas));
  assert.ok(a.payments.collected >= 1);
  assert.equal(a.ratings.average, 5);
  assert.equal(a.ratings.count, 1);
});

test("CSV export rows match the booking list", async () => {
  const rows = await listBookingsForExport();
  assert.ok(rows.length >= 8);
  assert.ok(rows[0].id.startsWith("AS-"));
});

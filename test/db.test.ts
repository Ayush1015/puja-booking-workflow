import { test } from "node:test";
import assert from "node:assert/strict";

// Point the data layer at a throwaway in-memory database before importing it.
process.env.AARADHYA_DB_URL = ":memory:";
// dynamic import of a TS module
const db = await import("../lib/db.ts");
const {
  listBookings,
  createBooking,
  advanceBooking,
  listNotifications,
  getStats,
  WorkflowError,
} = db;

test("the database seeds 8 sample bookings on first run", async () => {
  assert.equal((await listBookings()).length, 8);
  const stats = await getStats();
  assert.equal(stats.total, 8);
  assert.equal(stats.revenue, 26800);
});

test("createBooking assigns the next ID and sends a confirmation", async () => {
  const b = await createBooking({
    devotee_name: "Test Devotee",
    phone: "+919999999999",
    puja_name: "Ganesh Puja",
    booking_date: "2026-12-10",
    amount: 1500,
  });
  assert.equal(b.id, "AS-2026-0009");
  assert.equal(b.status, "Booking Confirmed");
  const history = await listNotifications(b.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].status, "Booking Confirmed");
  assert.ok(history[0].message.includes("Test Devotee"));
});

test("advanceBooking walks the full chain, then refuses with 409", async () => {
  assert.equal((await advanceBooking("AS-2026-0001")).booking.status, "Puja Started");
  assert.equal((await advanceBooking("AS-2026-0001")).booking.status, "Puja Completed");
  const done = await advanceBooking("AS-2026-0001", "admin", "https://youtu.be/demovideo1");
  assert.equal(done.booking.status, "Video Available");
  assert.equal(done.booking.video_url, "https://youtu.be/demovideo1");
  await assert.rejects(advanceBooking("AS-2026-0001"), (err: unknown) => {
    assert.ok(err instanceof WorkflowError);
    assert.equal(err.status, 409);
    return true;
  });

  // One notification per state, in order, no duplicates.
  const history = await listNotifications("AS-2026-0001");
  assert.deepEqual(
    history.map((n) => n.status),
    ["Booking Confirmed", "Puja Started", "Puja Completed", "Video Available"]
  );
});

test("advanceBooking on an unknown booking throws 404", async () => {
  await assert.rejects(advanceBooking("AS-2026-9999"), (err: unknown) => {
    assert.ok(err instanceof WorkflowError);
    assert.equal(err.status, 404);
    return true;
  });
});

test("search and status filters narrow the list", async () => {
  assert.equal((await listBookings({ q: "rudra" })).length, 1);
  assert.ok(
    (await listBookings({ status: "Video Available" })).every(
      (b) => b.status === "Video Available"
    )
  );
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { renderNotification } from "../lib/templates.ts";
import { WORKFLOW } from "../lib/workflow.ts";
import type { Booking } from "../lib/types.ts";

const booking: Booking = {
  id: "AS-2026-0042",
  devotee_name: "Rohan Sharma",
  phone: "+919830112233",
  puja_name: "Rudrabhishek",
  booking_date: "2026-12-04",
  amount: 2100,
  status: "Booking Confirmed",
  created_at: "2026-12-01T03:30:00.000Z",
  updated_at: "2026-12-01T03:30:00.000Z",
};

test("every template includes devotee name, puja name and booking ID", () => {
  for (const status of WORKFLOW) {
    const msg = renderNotification(booking, status);
    assert.ok(msg.includes("Rohan Sharma"), `${status}: devotee name`);
    assert.ok(msg.includes("Rudrabhishek"), `${status}: puja name`);
    assert.ok(msg.includes("AS-2026-0042"), `${status}: booking ID`);
  }
});

test("the confirmation template includes the puja date in en-IN format", () => {
  const msg = renderNotification(booking, "Booking Confirmed");
  assert.ok(msg.includes("4 December 2026"));
});

test("the video template links to the booking's video page", () => {
  const msg = renderNotification(booking, "Video Available");
  assert.ok(msg.includes("/video/AS-2026-0042"));
});

test("the video link is absolute when NEXT_PUBLIC_APP_URL is set", () => {
  process.env.NEXT_PUBLIC_APP_URL = "https://puja-booking-workflow.vercel.app";
  try {
    const msg = renderNotification(booking, "Video Available");
    assert.ok(
      msg.includes(
        "https://puja-booking-workflow.vercel.app/video/AS-2026-0042"
      )
    );
  } finally {
    delete process.env.NEXT_PUBLIC_APP_URL;
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { WORKFLOW, nextStatus, canAdvance } from "../lib/workflow.ts";

test("workflow defines the four required states in order", () => {
  assert.deepEqual(WORKFLOW, [
    "Booking Confirmed",
    "Puja Started",
    "Puja Completed",
    "Video Available",
  ]);
});

test("nextStatus walks the chain one step at a time", () => {
  assert.equal(nextStatus("Booking Confirmed"), "Puja Started");
  assert.equal(nextStatus("Puja Started"), "Puja Completed");
  assert.equal(nextStatus("Puja Completed"), "Video Available");
});

test("the last state is terminal", () => {
  assert.equal(nextStatus("Video Available"), null);
  assert.equal(canAdvance("Video Available"), false);
  assert.equal(canAdvance("Booking Confirmed"), true);
});

import type { AnyStatus, BookingStatus } from "./types";

// The booking lifecycle is a linear state machine. Keeping the states in one
// ordered list is the single source of truth for "what comes next".
export const WORKFLOW: BookingStatus[] = [
  "Booking Confirmed",
  "Puja Started",
  "Puja Completed",
  "Video Available",
];

/** The state after `current`, or null when the workflow is finished. */
export function nextStatus(current: AnyStatus): BookingStatus | null {
  const i = WORKFLOW.indexOf(current as BookingStatus);
  if (i === -1 || i === WORKFLOW.length - 1) return null;
  return WORKFLOW[i + 1];
}

/** True when a booking can still be advanced. */
export function canAdvance(current: AnyStatus): boolean {
  return nextStatus(current) !== null;
}

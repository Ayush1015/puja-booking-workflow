// Display formatting helpers shared by the UI pages. Pure functions, no
// dependencies, so they are trivial to unit-test and reuse.

/** 5100 -> "₹5,100" (Indian digit grouping). */
export function inr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

/** "2026-12-04" -> "4 Dec 2026". */
export function fmtDate(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** ISO timestamp -> "2 Dec, 11:11 pm" in IST. */
export function fmtTs(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

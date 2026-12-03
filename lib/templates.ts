import type { Booking, BookingStatus } from "./types";

// Notification templates: one per workflow state. Every template uses the
// devotee name, puja name and booking ID, per the assignment requirements.

function formatDate(isoDate: string): string {
  // "2026-12-04" -> "4 December 2026" (en-IN)
  const d = new Date(isoDate + "T00:00:00Z");
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Links inside notifications point back at the app. NEXT_PUBLIC_APP_URL is
// set in production so the WhatsApp message carries an absolute, clickable
// link; in local development it falls back to a relative path.
function appUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return `${base}${path}`;
}

const templates: Record<BookingStatus, (b: Booking) => string> = {
  "Booking Confirmed": (b) =>
    `Namaste ${b.devotee_name}! 🙏 Your booking ${b.id} for ${b.puja_name} on ` +
    `${formatDate(b.booking_date)} is confirmed. Our team will share the pandit ` +
    `details and joining link shortly. - Aaradhya Setu`,

  "Puja Started": (b) =>
    `Pranam ${b.devotee_name}! Your ${b.puja_name} (Booking ${b.id}) has begun. ` +
    `Pandit ji is performing the rituals now. We will notify you once the puja ` +
    `is complete. - Aaradhya Setu`,

  "Puja Completed": (b) =>
    `Dhanyavaad ${b.devotee_name}! Your ${b.puja_name} (Booking ${b.id}) is ` +
    `complete. Prasad will be prepared for dispatch and your puja video will be ` +
    `shared shortly. - Aaradhya Setu`,

  "Video Available": (b) =>
    `Namaste ${b.devotee_name}! The video of your ${b.puja_name} (Booking ` +
    `${b.id}) is now available. Watch it here: ${appUrl(`/video/${b.id}`)} ` +
    `- Aaradhya Setu`,
};

/** Render the notification message for a booking entering `status`. */
export function renderNotification(
  booking: Booking,
  status: BookingStatus
): string {
  return templates[status](booking);
}

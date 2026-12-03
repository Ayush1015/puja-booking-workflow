import type { Booking, NotificationKind } from "./types";

// Notification templates: one per workflow state, plus operational messages
// (reminder, priest assignment, payment, request outcomes). Every template
// uses the devotee name, puja name and booking ID, per the assignment
// requirements.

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
export function appUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return `${base}${path}`;
}

/** Extra data some templates need beyond the booking itself. */
export interface TemplateExtra {
  priest_name?: string;
  amount?: number;
  new_date?: string;
}

const templates: Record<
  NotificationKind,
  (b: Booking, extra?: TemplateExtra) => string
> = {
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

  Reminder: (b) =>
    `Namaste ${b.devotee_name}! 🙏 A gentle reminder: your ${b.puja_name} ` +
    `(Booking ${b.id}) is scheduled for tomorrow, ${formatDate(b.booking_date)}. ` +
    `Please keep the samagri ready. - Aaradhya Setu`,

  "Priest Assigned": (b, extra) =>
    `Namaste ${b.devotee_name}! Pandit ${extra?.priest_name ?? "ji"} has been ` +
    `assigned to your ${b.puja_name} (Booking ${b.id}) on ` +
    `${formatDate(b.booking_date)}. - Aaradhya Setu`,

  "Payment Received": (b, extra) =>
    `Dhanyavaad ${b.devotee_name}! We have received your payment of ` +
    `₹${(extra?.amount ?? b.amount).toLocaleString("en-IN")} for ${b.puja_name} ` +
    `(Booking ${b.id}). Your receipt: ${appUrl(`/receipt/${b.id}`)} - Aaradhya Setu`,

  "Booking Rescheduled": (b, extra) =>
    `Namaste ${b.devotee_name}! Your ${b.puja_name} (Booking ${b.id}) has been ` +
    `rescheduled to ${formatDate(extra?.new_date ?? b.booking_date)} as ` +
    `requested. - Aaradhya Setu`,

  "Booking Cancelled": (b) =>
    `Namaste ${b.devotee_name}! Your booking ${b.id} for ${b.puja_name} has ` +
    `been cancelled as requested. Any amount paid will be refunded within 5-7 ` +
    `working days. - Aaradhya Setu`,
};

/** Render the notification message for a booking event of `kind`. */
export function renderNotification(
  booking: Booking,
  kind: NotificationKind,
  extra?: TemplateExtra
): string {
  return templates[kind](booking, extra);
}

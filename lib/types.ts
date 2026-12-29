// Shared domain types.

export type BookingStatus =
  | "Booking Confirmed"
  | "Puja Started"
  | "Puja Completed"
  | "Video Available";

// A booking cancelled after an approved cancellation request leaves the
// linear workflow; it is a terminal state for display purposes.
export type AnyStatus = BookingStatus | "Cancelled";

export interface Booking {
  id: string; // human-readable booking ID, e.g. "AS-2026-0001"
  devotee_name: string;
  phone: string; // devotee's WhatsApp number (mock)
  puja_name: string;
  booking_date: string; // ISO date (yyyy-mm-dd) the puja is scheduled for
  amount: number; // INR
  status: AnyStatus;
  video_url: string | null; // the booking's own puja recording
  created_at: string; // ISO timestamp (UTC)
  updated_at: string; // ISO timestamp (UTC)
}

export type UserRole = "admin" | "customer";

export interface User {
  username: string;
  name: string;
  email: string | null; // for email notifications + email/OTP login
  phone: string | null; // customers: matches bookings.phone; also OTP login
  role: UserRole;
  password_hash: string;
  created_at: string;
}

/** What the signed session cookie carries (HMAC-signed, no server state). */
export interface SessionUser {
  sub: string; // username
  name: string;
  role: UserRole;
  phone: string | null;
  exp: number; // expiry, ms since epoch
}

// Notification kinds: the four workflow states plus operational messages
// (reminder, priest assignment, payment, request outcomes). Every kind has a
// template; each is stored at most once per booking (UNIQUE constraint).
export type NotificationKind =
  | BookingStatus
  | "Reminder"
  | "Priest Assigned"
  | "Payment Received"
  | "Booking Rescheduled"
  | "Booking Cancelled";

export interface Notification {
  id: number;
  booking_id: string;
  status: NotificationKind; // what triggered this message
  channel: string; // "whatsapp-mock" | "whatsapp" | "whatsapp-failed"
  recipient_phone: string;
  message: string; // rendered template text
  created_at: string; // ISO timestamp (UTC)
  // Meta Cloud API bookkeeping: the approved template's positional body
  // parameters (JSON array), the message id Meta returned, and the delivery
  // state its webhook last reported.
  template_params: string | null;
  wa_message_id: string | null;
  wa_status: string | null;
}

export interface Priest {
  id: number;
  name: string;
  phone: string;
  specialty: string;
  created_at: string;
}

/** Priest assigned to a booking (one active assignment per booking). */
export interface Assignment {
  booking_id: string;
  priest_id: number;
  assigned_at: string;
  priest_name?: string; // joined display field
}

/** One row per admin or system action on a booking. */
export interface AuditEntry {
  id: number;
  booking_id: string;
  action: string; // e.g. "advance", "assign-priest", "payment", "request-decision"
  actor: string; // admin name, customer name or "system"
  details: string;
  created_at: string;
}

export type PaymentStatus = "created" | "paid" | "failed";

export interface Payment {
  id: string; // internal payment id, e.g. "pay_Qx7..."
  booking_id: string;
  amount: number; // INR
  status: PaymentStatus;
  method: string | null; // "upi" | "card" | "netbanking"
  gateway: string; // "razorpay" | "razorpay-test-sim"
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface Rating {
  booking_id: string;
  stars: number; // 1-5
  comment: string | null;
  created_at: string;
}

export type RequestType = "reschedule" | "cancel";
export type RequestStatus = "pending" | "approved" | "rejected";

/** A devotee's reschedule/cancel request, decided by the admin team. */
export interface ChangeRequest {
  id: number;
  booking_id: string;
  type: RequestType;
  new_date: string | null; // reschedule only
  reason: string | null;
  status: RequestStatus;
  created_at: string;
  resolved_at: string | null;
  // joined display fields (admin list):
  devotee_name?: string;
  puja_name?: string;
  booking_date?: string;
}

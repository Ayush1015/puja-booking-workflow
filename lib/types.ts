// Shared domain types.

export type BookingStatus =
  | "Booking Confirmed"
  | "Puja Started"
  | "Puja Completed"
  | "Video Available";

export interface Booking {
  id: string; // human-readable booking ID, e.g. "AS-2026-0001"
  devotee_name: string;
  phone: string; // devotee's WhatsApp number (mock)
  puja_name: string;
  booking_date: string; // ISO date (yyyy-mm-dd) the puja is scheduled for
  amount: number; // INR
  status: BookingStatus;
  created_at: string; // ISO timestamp (UTC)
  updated_at: string; // ISO timestamp (UTC)
}

export type UserRole = "admin" | "customer";

export interface User {
  username: string;
  name: string;
  phone: string | null; // customers: matches bookings.phone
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

export interface Notification {
  id: number;
  booking_id: string;
  status: BookingStatus; // workflow state that triggered this message
  channel: string; // "whatsapp-mock" today; a real provider would add "whatsapp"
  recipient_phone: string;
  message: string; // rendered template text
  created_at: string; // ISO timestamp (UTC)
}

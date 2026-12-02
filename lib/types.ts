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

export interface Notification {
  id: number;
  booking_id: string;
  status: BookingStatus; // workflow state that triggered this message
  channel: string; // "whatsapp-mock" today; a real provider would add "whatsapp"
  recipient_phone: string;
  message: string; // rendered template text
  created_at: string; // ISO timestamp (UTC)
}

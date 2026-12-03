/**
 * Human-readable catalogue of the REST API, rendered at /api-docs and
 * exported as a Postman collection (public/postman-collection.json).
 * Keep in sync with app/api/** /route.ts.
 */
export interface ApiEndpoint {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  auth: "admin" | "devotee" | "any signed-in user" | "public";
  summary: string;
  body?: string;
}

export const API_ENDPOINTS: ApiEndpoint[] = [
  {
    method: "POST",
    path: "/api/auth/signup",
    auth: "public",
    summary: "Create a devotee account (name, email, phone, password). Signs the user in immediately. Rate limited: 5 per email per hour.",
    body: '{ "name": "Meera Nair", "email": "meera@example.com", "phone": "+919900112233", "password": "secret123" }',
  },
  {
    method: "POST",
    path: "/api/auth/login",
    auth: "public",
    summary: "Password sign-in. The identifier can be a username, email or phone number.",
    body: '{ "username": "sneha.iyer@example.com", "password": "puja123" }',
  },
  {
    method: "POST",
    path: "/api/auth/logout",
    auth: "any signed-in user",
    summary: "Clear the session cookie.",
  },
  {
    method: "POST",
    path: "/api/auth/otp/request",
    auth: "public",
    summary: "Send a 6-digit login code by email or WhatsApp (mock code returned in demo mode). Rate limited: 5 requests per identifier per 10 minutes.",
    body: '{ "identifier": "+919445667788" }',
  },
  {
    method: "POST",
    path: "/api/auth/otp/verify",
    auth: "public",
    summary: "Verify the code and sign in.",
    body: '{ "identifier": "+919445667788", "code": "123456" }',
  },
  {
    method: "GET",
    path: "/api/bookings",
    auth: "admin",
    summary: "List bookings. Supports ?status=, ?q= (name/phone/ID search) and ?date= filters.",
  },
  {
    method: "POST",
    path: "/api/bookings",
    auth: "admin",
    summary: "Create a booking; the devotee gets the 'Booking Confirmed' WhatsApp + email.",
    body: '{ "devotee_name": "Rohan Sharma", "phone": "+919830112233", "puja_name": "Griha Pravesh", "booking_date": "2026-12-20", "amount": 5100 }',
  },
  {
    method: "GET",
    path: "/api/bookings.csv",
    auth: "admin",
    summary: "Download all bookings as a CSV export.",
  },
  {
    method: "GET",
    path: "/api/bookings/:id",
    auth: "any signed-in user",
    summary: "Booking detail with notification history, priest assignment and payment (devotees only see their own).",
  },
  {
    method: "POST",
    path: "/api/bookings/:id/advance",
    auth: "admin",
    summary: "Move the booking to the next workflow state. Reaching 'Video Available' requires a videoUrl.",
    body: '{ "videoUrl": "https://youtube.com/watch?v=..." }',
  },
  {
    method: "POST",
    path: "/api/bookings/:id/video",
    auth: "admin",
    summary: "Attach or replace the video for a booking (uploaded file URL or YouTube/Drive link).",
    body: '{ "videoUrl": "https://...blob.vercel-storage.com/puja.mp4" }',
  },
  {
    method: "POST",
    path: "/api/bookings/:id/assign-priest",
    auth: "admin",
    summary: "Assign a priest to the booking.",
    body: '{ "priestId": 2 }',
  },
  {
    method: "POST",
    path: "/api/bookings/:id/rate",
    auth: "devotee",
    summary: "Devotee rates a completed puja (1-5 stars plus optional comment).",
    body: '{ "stars": 5, "comment": "Beautifully conducted" }',
  },
  {
    method: "POST",
    path: "/api/bookings/:id/request",
    auth: "devotee",
    summary: "Devotee asks to reschedule or cancel; lands in the admin request queue.",
    body: '{ "kind": "reschedule", "proposed_date": "2026-12-22", "reason": "Family function" }',
  },
  {
    method: "GET",
    path: "/api/requests",
    auth: "admin",
    summary: "Pending reschedule/cancel requests.",
  },
  {
    method: "POST",
    path: "/api/requests/:id/decide",
    auth: "admin",
    summary: "Approve or decline a devotee request; the devotee is notified.",
    body: '{ "decision": "approved" }',
  },
  {
    method: "GET",
    path: "/api/priests",
    auth: "admin",
    summary: "List priests with their bookings (powers the calendar).",
  },
  {
    method: "POST",
    path: "/api/priests",
    auth: "admin",
    summary: "Add a priest.",
    body: '{ "name": "Pt. Ramesh Shastri", "specialty": "Griha Pravesh" }',
  },
  {
    method: "GET",
    path: "/api/notifications",
    auth: "admin",
    summary: "WhatsApp outbox plus the email log (?booking_id= filters one booking).",
  },
  {
    method: "GET",
    path: "/api/stats",
    auth: "admin",
    summary: "Dashboard + analytics numbers (revenue, ratings, funnel, priests).",
  },
  {
    method: "POST",
    path: "/api/reminders/run",
    auth: "admin",
    summary: "Send 24-hour reminders for tomorrow's pujas (same job the cron calls).",
  },
  {
    method: "GET",
    path: "/api/cron/reminders",
    auth: "public",
    summary: "Vercel Cron entry point for daily 24h reminders (secured by CRON_SECRET when set).",
  },
  {
    method: "POST",
    path: "/api/payments/order",
    auth: "devotee",
    summary: "Create a Razorpay order for the booking amount (simulated when no keys are set).",
    body: '{ "bookingId": "AS-2026-0001" }',
  },
  {
    method: "POST",
    path: "/api/payments/confirm",
    auth: "devotee",
    summary: "Confirm a payment after checkout; marks the booking paid and issues a receipt.",
    body: '{ "bookingId": "AS-2026-0001", "orderId": "order_...", "paymentId": "pay_...", "signature": "..." }',
  },
  {
    method: "POST",
    path: "/api/uploads/video",
    auth: "admin",
    summary: "Upload a video file to blob storage; returns the public URL to attach to a booking.",
  },
];

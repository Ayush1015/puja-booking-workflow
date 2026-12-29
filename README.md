# Aaradhya Setu - Booking Workflow & Notifications

SDE Intern assignment, **Option 3: Full-Stack Booking Workflow & Notifications**.

A workflow system for puja bookings. An admin moves each booking through a
fixed lifecycle, and every status change automatically generates a WhatsApp
notification (mocked) from a template and stores it in a notification history.

## Workflow

```
Booking Confirmed  →  Puja Started  →  Puja Completed  →  Video Available
```

States are linear: a booking can only move one step forward, never skip or go
back. The state machine lives in `lib/workflow.ts` as a single ordered list.

## Screenshots

| | |
| --- | --- |
| ![Sign in](docs/screenshots/login-light.png) | ![Admin dashboard, light](docs/screenshots/admin-dashboard-light.png) |
| Sign in (password or one-time code) | Admin dashboard with the four workflow stages |
| ![Admin dashboard, dark](docs/screenshots/admin-dashboard-dark.png) | ![Analytics](docs/screenshots/admin-analytics-dark.png) |
| Dark mode | Analytics: revenue, funnel, top pujas |
| ![Devotee portal](docs/screenshots/devotee-portal-light.png) | ![Puja video](docs/screenshots/devotee-video-light.png) |
| Devotee portal: live stepper, UPI test checkout, ratings | Puja video delivered in the portal |
| ![API docs](docs/screenshots/api-docs-dark.png) | ![Mobile](docs/screenshots/devotee-portal-mobile.png) |
| Built-in API documentation | Fully responsive on mobile |

## Features (mapped to the assignment)

- **Admin interface to move a booking through the workflow** - dashboard
  table (`/`) with a "Mark \<next state\>" action per booking, plus a details
  dialog with a workflow stepper and an advance button.
- **Automatic notification on every status change** - the `advance` API
  updates the booking and creates the notification in one database
  transaction.
- **Templates with dynamic devotee name, puja name and booking ID** -
  `lib/templates.ts`, one template per state.
- **Notification history saved and displayed** - `notifications` table;
  per-booking history in the details dialog and a WhatsApp-style outbox at
  `/outbox`.
- **Mock or real WhatsApp** - by default messages are rendered and stored
  with channel `whatsapp-mock`. Set two env vars and the same notifications
  go out over the real Meta WhatsApp Cloud API (see "Going live with real
  WhatsApp").

## Roles and login

Two sign-in roles share one login page (`/login`):

- **Admin (Aaradhya Setu team)** - the workflow dashboard, outbox, stats and
  all admin APIs. Every admin API returns `401`/`403` without an admin
  session, and the dashboard pages redirect to `/login`.
- **Customer (devotee)** - `/my`, a portal showing only the bookings made
  with their phone number: live status stepper, the WhatsApp messages they
  received, and the puja video once available. A customer opening another
  devotee's video link sees a privacy notice instead.

**Real accounts.** Devotees can create their own account at `/signup`
(name, email, phone, password) and sign in with **username, email or phone
number** - one identifier field. There is also a passwordless option at
`/login/otp`: a 6-digit code delivered by email (or WhatsApp when Meta
credentials are set), hashed in the database with a 10-minute expiry and
5 attempts. Passwords are hashed with scrypt (per-user salt); sessions are
HMAC-signed http-only cookies.

Demo accounts (seeded): `admin / admin123` for the team, and devotees
`sneha`, `priya`, `rohan`, `kavya` with password `puja123` (their seeded
emails like `sneha.iyer@example.com` and phones like `+919445667788` work
as identifiers too). In demo mode the OTP screen shows the code, so the
flow is testable with no external provider.

**Per-booking videos.** When the admin advances a booking to "Video
Available" they must attach that puja's own recording: upload the video
file (stored in Vercel Blob) or paste a YouTube / Google Drive link. The
devotee's page at `/video/<booking-id>` plays that booking's own video -
uploaded files stream directly, YouTube/Drive links embed - and the "Video
Available" WhatsApp + email link straight to it. Customers only ever see
their own bookings' videos.

## Extended features

- **Priest assignment + schedule calendar** - four seeded priests; assign one
  from the booking dialog (devotee is notified on WhatsApp), and see every
  puja with its priest on the month calendar at `/calendar`.
- **Payments (Razorpay TEST / UPI simulator)** - devotees pay from `/my`.
  With `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` set, the real Razorpay
  checkout opens in TEST mode (signature verified server-side); without keys
  a clearly-labelled simulator keeps the whole flow demoable. A paid booking
  gets a print-friendly receipt at `/receipt/<booking-id>` and a WhatsApp
  confirmation.
- **Analytics** - `/analytics`: revenue, per-state counts, top pujas,
  payment collection and average rating, rendered as CSS bar charts.
- **Audit log** - every status advance, priest assignment, payment, rating
  and request decision is written to `audit_log` and browsable at `/audit`.
- **Live status updates** - the devotee portal re-fetches every 15 seconds
  (green "Live" pill), so status changes and new WhatsApp messages appear
  without a refresh.
- **Ratings and feedback** - once the video is available, the devotee leaves
  1-5 stars and a comment (one rating per booking).
- **Reschedule / cancel requests** - devotees request a new date or a
  cancellation from `/my`; the team approves or rejects from `/requests`,
  which applies the change and WhatsApps the devotee the outcome.
- **24-hour reminders** - `runDueReminders()` sends a WhatsApp reminder for
  tomorrow's pujas. It runs automatically via a daily Vercel cron
  (`/api/cron/reminders`, 09:00 IST) and can be triggered by hand from the
  dashboard ("Send reminders" button). Idempotent - a booking is never
  reminded twice.
- **CSV export** - "Export CSV" on the dashboard downloads all bookings
  (with priest and payment status) from `/api/bookings.csv`.
- **Mobile-friendly + dark mode** - responsive layout down to phone widths
  (collapsible nav, scrollable tables, compact calendar) and a dark theme
  toggled from the top bar, saved in `localStorage` with an OS-preference
  default and no flash of the wrong theme on load.

## Quality-of-life features

- **Stat cards** - total bookings, revenue and per-state counts
  (`GET /api/stats`), refreshed after every change.
- **Recent notifications feed** - latest activity across all bookings;
  clicking an item opens that booking.
- **New booking dialog** - validated form (with a puja-name datalist);
  creating a booking starts the workflow and generates the confirmation
  notification.
- **Search, status filters and column sorting** - search and filtering run
  in the API (SQL), sorting by devotee, date or amount is client-side.
- **Fluent animations** - staggered row entrances, dialog pop-in, toast
  slide-up, animated stepper - all pure CSS transitions/keyframes, no
  animation library. Honors `prefers-reduced-motion`.
- **Loading states and feedback** - skeleton cards/rows while fetching,
  toast messages for every success and error, Esc/backdrop to close dialogs,
  visible focus styles.
- **Unit tests** - `npm test` runs 36 tests over the state machine, the
  templates, the data layer (including the idempotency guarantees), auth and
  the delivery fallback - using Node's built-in test runner, no framework to
  install.

## Tech stack

- **Next.js 15 (App Router) + React 19 + TypeScript** - UI and API routes in
  one project.
- **SQLite via libSQL** - same code and SQL everywhere: a plain local SQLite
  file (`data/aaradhya.db`) in development, `:memory:` in tests, and a
  serverless [Turso](https://turso.tech) database in production. No external
  service to install for local development.

## Run it

Requires Node.js 22.6+ (tests use Node's built-in TypeScript type stripping).

```bash
npm install
npm run dev     # http://localhost:3000 (redirects to /login)
npm test        # 16 unit tests
```

Sign in as `admin / admin123` for the workflow dashboard, or as a devotee
(`sneha / puja123`) for the customer portal.

The database is created and seeded with 8 sample bookings and the demo
accounts on first run. For a production build: `npm run build && npm start`.
To reset the demo data, stop the server and delete `data/aaradhya.db`.

## Deploy (Vercel + Turso)

The app deploys to Vercel as-is. Storage is configured with two environment
variables:

| Variable | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | `libsql://<your-database>.turso.io` |
| `TURSO_AUTH_TOKEN` | database auth token from the Turso dashboard |
| `AUTH_SECRET` | required in production: any random string of at least 16 characters. Signs the session cookies. |
| `NEXT_PUBLIC_APP_URL` | e.g. `https://your-app.vercel.app` - makes WhatsApp message links absolute |

Without the Turso variables the app falls back to the local SQLite file,
which is exactly what you want for local development.

Set `AUTH_SECRET` before the first deploy. In production the app refuses to
sign or accept a session without it, rather than falling back to a key that
anyone could guess, so login returns an error until the variable is set. Local
development keeps a fixed dev-only key so `npm run dev` needs no configuration.

## Payments: real Razorpay

Full setup, webhook and live-mode steps: **[docs/GOING-LIVE.md](docs/GOING-LIVE.md)**.

The short version: the app creates real Razorpay orders and verifies the
checkout signature. Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test keys
are free) plus `RAZORPAY_WEBHOOK_SECRET` and point a webhook at
`/api/webhooks/razorpay`. With the webhook in place a booking is marked paid by
Razorpay's own `payment.captured` event, re-read from their API, instead of by
the browser staying open. Approving a cancellation of a paid booking issues a
real refund and records the refund id in the audit log. The checkout note reads
the mode from the key prefix, so it says "test mode" for `rzp_test_` keys and
"Secured by Razorpay" for `rzp_live_` ones - no code change between the two.

Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test-mode keys from the
Razorpay dashboard) as Vercel env vars and redeploy. The devotee checkout
then opens the real Razorpay UI in TEST mode - no real money moves - and the
server verifies the payment signature before marking the booking paid.
Without the keys, the built-in simulator runs the same flow locally.

## Going live with real WhatsApp

Full setup, template text and webhook steps: **[docs/GOING-LIVE.md](docs/GOING-LIVE.md)**.

Meta only allows free-form text inside a 24-hour window that opens when the
devotee messages the business number, so every booking notification goes out
as an **approved template** (`booking_status_update`, five body variables).
The app records Meta's message id and its webhook stamps `delivered` / `read`
onto the notification, so the outbox shows what actually happened. When the
devotee replies, the app records the inbound message and uses free-form text
for the next 24 hours.

By default every notification is stored with channel `whatsapp-mock` and no
message leaves the app. To send real messages via Meta's WhatsApp Cloud API
(free test number, no paid service):

1. Create a developer app at <https://developers.facebook.com> and add the
   **WhatsApp** product.
2. In the WhatsApp quickstart, copy the **temporary access token** and the
   **phone number ID** of the free test number.
3. Add your own phone number under **recipient numbers** and verify it (the
   free test number can only message verified recipients).
4. Set `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` in the
   environment (Vercel project settings, or `.env` locally) and restart.

That is all: `lib/notify.ts` detects the credentials and delivers every new
notification over the Cloud API, stamping the stored row `whatsapp` (or
`whatsapp-failed` with the error logged if Meta rejects it). Without the
variables everything stays on the mock - the workflow never depends on the
network. Meta's temporary token expires after 24 hours; a permanent token
comes from a Meta system user when needed.

## Going live with real email

Every status change also emails the devotee. Without configuration the email
is stored in the log with channel `email-mock` (see the Outbox page). To send
real emails, configure either free provider (Resend is tried first, then
Brevo; both are free without a card):

**Resend (100 emails/day)**

1. Create a free account at <https://resend.com>.
2. Create an API key (API keys > Add API key).
3. Set `RESEND_API_KEY` as a Vercel env var and redeploy. Without a verified
   domain, mail goes from `onboarding@resend.dev`, which Resend allows to
   send to the account owner's own address; override with `RESEND_FROM` once
   you verify a domain.

**Brevo (300 emails/day)**

1. Create a free account at <https://www.brevo.com> and verify your sender
   address (Settings > Senders, e.g. your Gmail).
2. Create an API key (SMTP & API > API Keys).
3. Set `BREVO_API_KEY` and `EMAIL_FROM` (the verified sender address) as
   Vercel env vars and redeploy.

**Recipient allowlist (both providers)**

Brevo is tried first, because a verified sender address there can mail any
recipient while Resend without a verified domain can only mail the account
owner. For a real product leave `EMAIL_ALLOWLIST` unset: every recipient then
gets real mail. Set it (comma-separated addresses) only for a public demo that
must not mail strangers - everything outside the list then stays on the
`email-mock` log. Two caps apply either way: five emails per recipient per
hour and `EMAIL_DAILY_CAP` (default 100) per day, logged as `email-throttled`
when hit.

Rows then stamp `email` (or `email-failed` with the provider error kept in
the log). Login OTP codes go through the same path. OTP requests are rate
limited (5 per identifier per 10 minutes) and signups too (5 per email per
hour), tracked in the `rate_limits` table.

## Video uploads (Vercel Blob)

Pasting a YouTube/Drive link always works with zero setup. Direct file
uploads need a free Vercel Blob store (1 GB on the Hobby plan):

1. Vercel dashboard > Storage > Create Database > Blob, connect it to this
   project - Vercel sets `BLOB_READ_WRITE_TOKEN` automatically.
2. Redeploy. The upload button in the booking dialog then returns a public
   blob URL that is attached to the booking.

Without the store the upload endpoint returns `501` and the UI asks for a
pasted link instead, so the workflow is never blocked.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/bookings?q=&status=` | List bookings, optional search + status filter |
| POST | `/api/bookings` | Create a booking (starts at "Booking Confirmed", confirmation notification generated) |
| GET | `/api/bookings/:id` | Booking details + its notification history |
| POST | `/api/bookings/:id/advance` | Move one step forward; returns updated booking + the notification created |
| GET | `/api/notifications?booking_id=` | Notification history (all, or one booking) |
| GET | `/api/stats` | Totals for the stat cards |
| GET | `/api/priests` | List priests |
| POST | `/api/bookings/:id/assign-priest` | Assign a priest (admin); notifies the devotee |
| POST | `/api/bookings/:id/rate` | Devotee rates a completed puja (1-5 + comment) |
| POST | `/api/bookings/:id/request` | Devotee requests reschedule/cancel |
| GET | `/api/requests` | Admin queue of change requests |
| POST | `/api/requests/:id/decide` | Approve/reject; applies the change + notifies |
| POST | `/api/payments/order` | Start a payment (real Razorpay order or simulator) |
| POST | `/api/webhooks/razorpay` | Razorpay `payment.captured` / `payment.failed`, signature verified |
| GET/POST | `/api/webhooks/whatsapp` | Meta webhook: handshake, delivery receipts, inbound replies |
| POST | `/api/payments/confirm` | Confirm payment (signature-checked when real) |
| GET | `/api/bookings.csv` | CSV export of all bookings |
| GET | `/api/cron/reminders` | Daily cron: 24h reminders (bearer `CRON_SECRET` or admin) |
| POST | `/api/reminders/run` | Manually send due reminders (admin) |
| POST | `/api/auth/login` | Verify credentials (username, email or phone), set the session cookie |
| POST | `/api/auth/logout` | Clear the session cookie |
| POST | `/api/auth/signup` | Create a devotee account (scrypt-hashed password), sign in immediately |
| POST | `/api/auth/otp/request` | Send a 6-digit login code by email/WhatsApp (mock in demo mode) |
| POST | `/api/auth/otp/verify` | Verify the code and sign in |
| POST | `/api/bookings/:id/video` | Attach/replace the booking's own puja video (admin) |
| POST | `/api/uploads/video` | Upload a video file to blob storage (admin) |

The same table with sample request bodies is rendered in-app at `/api-docs`,
and `public/postman-collection.json` imports straight into Postman.

All admin routes require an admin session (`401` signed out, `403` for
customers). Devotee routes (`rate`, `request`, `payments`, receipt) require
the booking owner's session.

Example:

```bash
curl -X POST http://localhost:3000/api/bookings/AS-2026-0001/advance
```

Errors: `404` unknown booking, `409` already at the final state (or a
concurrent change / duplicate account), `400` invalid payload - including
advancing to "Video Available" without a video.

## Backend architecture

The backend is a clean REST API built on Next.js route handlers
(`app/api/**/route.ts`) - same repo, same deploy, no separate server to
host or pay for:

- **Routes** validate input, call the data layer and shape errors. A shared
  `WorkflowError(status, message)` becomes a consistent JSON error.
- **`lib/db.ts`** is the data layer: all SQL lives here (Turso / libSQL),
  with transactions around multi-write operations (advance + notification,
  create + confirmation) and schema migrations that run idempotently at
  startup.
- **`lib/auth.ts`** is the auth middleware: `getSessionUser()` verifies the
  HMAC-signed cookie, `adminGuard()` protects admin routes, and devotee
  routes check booking ownership against the session's phone.
- **`lib/notify.ts` / `lib/notify-email.ts` / `lib/video.ts`** are services
  for WhatsApp, email and video-source classification - each is
  real-when-configured with a working mock fallback.

A separately hosted Express/FastAPI server was deliberately **not** used:
it would add a second deploy, CORS and cold-start cost on free tiers while
adding no capability the route handlers don't already provide.

## Project structure

```
app/
  page.tsx                Admin dashboard guard -> components/Dashboard.tsx
  login/page.tsx          Shared sign-in for both roles
  my/page.tsx             Devotee portal (status, pay, rate, requests, video)
  video/[id]/page.tsx     Puja video page (private to the devotee + team)
  receipt/[bookingId]/    Print-friendly payment receipt (owner + team)
  calendar/page.tsx       Month calendar: pujas + assigned priests
  requests/page.tsx       Admin approve/reject queue
  analytics/page.tsx      Charts: status, revenue, top pujas, ratings
  audit/page.tsx          Audit log of every admin/system action
  outbox/page.tsx         Mock WhatsApp outbox guard -> components/Outbox.tsx
  api/bookings/...        Bookings, advance, assign-priest, rate, request
  api/payments/...        Payment order + confirm
  api/requests/...        Change-request queue + decide
  api/priests/...         Priest list
  api/cron/...            Daily reminders cron
  api/reminders/...       Manual reminder run
  api/notifications/...   Notification history endpoint
  api/stats/...           Dashboard totals endpoint
  api/auth/...            Login / logout endpoints
components/
  Dashboard.tsx           Admin dashboard (table, dialogs, stats, activity)
  BookingsTable.tsx       Sortable table with advance + watch-video actions
  BookingModal.tsx        Details dialog: stepper, priest assign, history
  NewBookingModal.tsx     Validated create-booking form
  Outbox.tsx              WhatsApp-style outbox (chat bubbles)
  LiveRefresh.tsx         15s auto-refresh pill for the devotee portal
  PaySection.tsx          UPI payment (real Razorpay checkout or simulator)
  RateCard.tsx            Star rating + feedback form
  RequestSection.tsx      Devotee reschedule/cancel controls
  RequestList.tsx         Admin approve/reject cards
  StatsBar.tsx, ActivityFeed.tsx, StatusBadge.tsx, Toast.tsx, UserMenu.tsx
lib/
  workflow.ts             The state machine (ordered states, nextStatus)
  templates.ts            Notification templates (all 9 kinds)
  notify.ts               Delivery: approved template or 24h free-form text
  whatsapp.ts             Meta Cloud API client: templates, text, signatures
  payments.ts             Razorpay TEST order creation + signature check
  auth.ts                 Sessions (HMAC cookie), login, role guards
  password.ts             scrypt password hashing
  db.ts                   SQLite schema, seed data, queries, transactions
  format.ts               ₹/date/time formatting helpers
  types.ts                Shared domain types
public/videos/            Sample puja recording for the video page
test/
  workflow.test.ts        State machine
  templates.test.ts       Template requirements (name, puja, booking ID, links)
  db.test.ts              Data layer, incl. full chain + 409/404 + idempotency
  auth.test.ts            Password hashing, seeded roles, portal scoping, mock fallback
  features.test.ts        Priests, payments, ratings, requests, analytics, CSV
screenshots/              UI screenshots (dashboard, dialogs, outbox)
```

## Design decisions

- **One data layer, any SQLite backend** (`lib/db.ts`) - built on libSQL:
  a local file in development, `:memory:` in tests, Turso (managed serverless
  SQLite) in production. Switching backends is configuration, not code, and
  moving to Postgres later would still touch only this file.
- **Idempotent transitions** - `advanceBooking` runs in a transaction: the
  `UPDATE` guards on the status that was read, and `notifications` has
  `UNIQUE(booking_id, status)`. A double-click or retry can never skip a
  state or send the same notification twice.
- **Timestamps stored in UTC, rendered in Asia/Kolkata** - the database never
  depends on the server's local timezone.
- **Channel field on notifications** - `whatsapp-mock` in demo mode,
  `whatsapp` once the Cloud API delivers for real; the workflow and
  templates never change, only delivery (`lib/notify.ts`). Delivery happens
  after the transaction commits, so a WhatsApp outage can never roll back a
  status change.
- **Stateless auth, two roles** - scrypt-hashed passwords in the `users`
  table and an HMAC-signed cookie (`lib/auth.ts`); no session store, no
  external auth service, and every admin API/page enforces the role.
- **Customer data is scoped by phone number** - the portal query
  (`listBookingsByPhone`) filters server-side; customers never receive other
  devotees' data, and the video page re-checks ownership.
- **CSS-only animations** - transitions and keyframes with staggered delays
  (`--i` custom property) give the UI its motion without a JavaScript
  animation library, and a `prefers-reduced-motion` query disables them for
  users who ask for that.
- **State machine as an ordered list** (`lib/workflow.ts`) - "what comes
  next" is defined in exactly one place, so the UI button, the API and the
  templates can never disagree. Adding a state means one string here plus one
  template.
- **Dummy data** - 8 seeded bookings across all four states, per the
  assignment's "dummy data and mock integrations are acceptable".

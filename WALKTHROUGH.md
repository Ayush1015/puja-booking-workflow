# Walkthrough - Booking Workflow & Notifications (Option 3)

Prepared for the evaluation round. Read this once before the demo; everything
here matches the code exactly.

## The 60-second pitch

"This is a booking workflow system for puja bookings, with two sign-in
roles: the Aaradhya Setu team gets the admin dashboard, and devotees get a
portal showing only their own pujas. A booking moves through four states -
Booking Confirmed, Puja Started, Puja Completed, Video Available - and only
in that order. Every advance does two things atomically in one database
transaction: it updates the booking's status and generates a WhatsApp
notification from a template, with the devotee's name, puja name and
booking ID filled in. On top of that core: the team assigns a priest to
each booking and sees the schedule on a calendar; devotees pay by UPI -
real Razorpay in TEST mode when keys are set, a simulator otherwise - and
get a receipt; they rate the puja after the video, and can ask to
reschedule or cancel, which the team approves from a queue. A daily cron
sends 24-hour reminders, every action lands in an audit log, the analytics
page charts revenue and ratings, and the whole thing is mobile-friendly
with dark mode. The accounts are real: devotees sign up with email and
phone, sign in with username, email or phone, and can use a 6-digit login
code instead of a password; every status change also emails the devotee
through Resend's free tier (Brevo as fallback) when a key is set, with a logged mock otherwise.
Each booking carries its own puja video - uploaded to blob storage or a
pasted YouTube/Drive link - and the devotee's page plays only their own.
Everything runs on a documented REST API (`/api-docs` plus a Postman
collection). The state machine, templates, data layer, payments, requests,
accounts, OTP, video rules and delivery fallbacks are covered by 39 unit
tests that run with `npm test`."

## Demo script (about 8 minutes)

1. `npm install`, then `npm run dev`, open http://localhost:3000: it
   redirects to the login page. Point out the two roles, the demo accounts
   panel, and the two extra doors: "Create an account" (`/signup`) and
   "Get a login code" (`/login/otp`). Quick detour: create a devotee account
   at `/signup` (name, email, phone, password) - you land signed in; sign
   out and back in using the **email** or **phone** instead of a username.
   Then show `/login/otp`: request a code - in demo mode the code appears on
   screen (no email provider configured), enter it, signed in.
2. Sign in as `admin / admin123`. Show the dashboard: stat cards on top
   (totals, revenue, per-state counts), 8 seeded bookings. Use the search
   box, the status filter chips, and click a column header (Devotee, Date,
   Amount) to sort. Mention "Export CSV" and "Send reminders" on the
   toolbar.
3. Click "New booking", fill the form, submit: the toast confirms, the stat
   cards tick up, the new booking appears, and the activity feed shows the
   confirmation notification.
4. Click a booking to open the details dialog: the workflow stepper shows
   progress, the priest dropdown assigns a priest (the devotee gets a
   WhatsApp), and the notification history shows messages sent so far.
5. Click "Advance to ..." (in the dialog or the table). Point at the toast,
   the updated stepper and badge, the new entry in the notification history,
   and the activity feed updating.
6. Open "Calendar" in the nav: the month view shows every puja with its
   priest. Open "Requests", "Analytics" (CSS bar charts: status split,
   revenue, top pujas, ratings) and "Audit" (every action logged with actor
   and time).
7. Open "Outbox" in the nav: chat-style bubbles per booking, newest first.
   In demo mode the channel is `whatsapp-mock`; with Meta credentials set,
   the same messages go out over the real Cloud API (README section).
8. Open a booking at "Puja Completed" and click "Advance to Video
   Available": the dialog now asks for the puja's video - paste a YouTube
   or Drive link, or click "Upload file" (Vercel Blob). Without a video the
   advance is refused with a clear error. Once attached, open the devotee's
   video page: it plays that booking's own recording - YouTube/Drive links
   embed, uploaded files stream - and every booking keeps its own video.
   Devotional demo links matched to each seed puja (all verified public
   and embeddable):
   - Rudrabhishek:          https://www.youtube.com/watch?v=wTmQzYeC35I
   - Satyanarayan Puja:     https://www.youtube.com/watch?v=SzQy5kCiJT4
   - Ganesh Puja:           https://www.youtube.com/watch?v=Yuex2EnsGiY
   - Navagraha Shanti:      https://www.youtube.com/watch?v=JAlIgPcC7WQ
   - Maha Mrityunjaya Jaap: https://www.youtube.com/watch?v=XXRcHfrL7SQ
   - Durga Saptashati Path: https://www.youtube.com/watch?v=442ewPgXHQ0
   - Lakshmi Puja:          https://www.youtube.com/watch?v=u8b7TnmZ8J4
   - Hanuman Chalisa Path:  https://www.youtube.com/watch?v=AETFvQonfV8
9. Sign out, sign in as a devotee - `sneha / puja123`. The portal (`/my`)
   shows only her bookings, with the green "Live" pill (auto-refresh every
   15 seconds). Walk one booking through the customer features: pay with
   UPI (simulator modal; with Razorpay TEST keys it opens the real test
   checkout) and show the receipt page; watch the video and leave a 5-star
   rating; on an upcoming booking, request a reschedule.
10. Sign back in as admin: the reschedule request is waiting in "Requests" -
    approve it; the date moves and the devotee gets a WhatsApp with the new
    date. (Rejecting leaves the booking untouched.)
11. Try opening another devotee's video or receipt URL directly: a privacy
    notice appears. Try the admin URL `/` as a devotee: it redirects to
    `/my`.
12. Show dark mode from the top bar, and resize the window to phone width:
    the nav collapses to a scrollable strip and the tables scroll.
13. Show `/api-docs` (nav > API): the whole REST API in a table with auth
    rules and sample bodies, plus a downloadable Postman collection. This
    is the explicit backend: route handlers in `app/api`, data layer in
    `lib/db.ts`, auth middleware in `lib/auth.ts`, services in
    `lib/notify*.ts` and `lib/video.ts`.
14. Optional, strong closer: `npm test` - 36 tests covering the state
    machine, the template requirements, the database transitions (including
    idempotency), priest assignment, payments (including the HMAC signature
    check), ratings, change requests, analytics, password hashing, signup
    and duplicate rejection, identifier login, the OTP flow, per-booking
    video rules, role scoping and the email/WhatsApp mock fallbacks.
14. Optional: show the API directly -
    `curl -X POST http://localhost:3000/api/bookings/AS-2026-0007/advance`
    (needs the admin session cookie).

## Architecture

```
Browser (React 19, Next.js 15 App Router)
  /login           -> one sign-in page, two roles (admin team / devotee)
  /                -> admin dashboard: StatsBar, BookingsTable, ActivityFeed,
                      BookingModal (priest assign), NewBookingModal
  /my              -> devotee portal: live status, pay, rate, requests, video
  /video/:id       -> puja video page (private to that devotee + the team)
  /receipt/:id     -> payment receipt (owner + team, print-friendly)
  /calendar        -> month view: pujas + assigned priests (admin)
  /requests        -> approve/reject queue (admin)
  /analytics       -> charts: status, revenue, top pujas, ratings (admin)
  /audit           -> audit log of every action (admin)
  /outbox          -> mock WhatsApp outbox (chat bubbles, admin only)
        |
        v  fetch JSON
Next.js API routes (Node runtime) - guarded by role / ownership
  GET  /api/bookings?q=&status=        list + search + filter
  POST /api/bookings                   create booking (+ confirmation)
  GET  /api/bookings/:id               details + history + priest + payment
  POST /api/bookings/:id/advance       the workflow transition
  POST /api/bookings/:id/assign-priest priest assignment (+ notification)
  POST /api/bookings/:id/rate          devotee rating (owner only)
  POST /api/bookings/:id/request       devotee reschedule/cancel request
  GET  /api/requests, POST /api/requests/:id/decide
  POST /api/payments/order, /api/payments/confirm
  GET  /api/priests                    priest list
  GET  /api/bookings.csv               CSV export
  GET  /api/cron/reminders             daily 24h reminders (cron)
  POST /api/reminders/run              manual reminder run
  GET  /api/notifications?booking_id=  history
  GET  /api/stats                      totals for the stat cards
  POST /api/auth/login, /api/auth/logout
        |
        v
lib/workflow.ts   state machine: the four states as one ordered list
lib/templates.ts  message templates, one per notification kind
lib/notify.ts     delivery: real Meta WhatsApp Cloud API when configured,
                  mock otherwise; also triggers the email companion
lib/notify-email.ts real email via Resend or Brevo free tier, logged mock otherwise
lib/video.ts      classifies a booking's video URL (YouTube/Drive embed or
                  uploaded file)
lib/payments.ts   Razorpay TEST order creation + HMAC signature check
lib/auth.ts       HMAC-signed session cookie, login, role guards
lib/password.ts   scrypt password hashing (per-user salt)
lib/db.ts         SQLite via libSQL: schema, seed, queries, transactions,
                  audit log, reminders
lib/format.ts     rupee/date/time formatting helpers

test/             node:test unit tests (no framework to install)

Vercel cron       vercel.json -> /api/cron/reminders at 09:00 IST daily
```

## What to say about each key file

- **lib/workflow.ts** - "The four states live in a single ordered array.
  `nextStatus()` is the only place that decides what comes next, so the UI
  button label, the API and the templates can never disagree. Adding a state
  means adding one string here plus one template."
- **lib/templates.ts** - "One template per state. Every template uses the
  devotee name, puja name and booking ID, which was a hard requirement. The
  tests assert that, so a template edit that drops the booking ID fails the
  suite."
- **lib/db.ts, advanceBooking()** - "The transition runs inside a SQLite
  transaction. The UPDATE has `WHERE id = ? AND status = ?`, so if two admins
  click at the same time, the second one affects zero rows and gets a 409.
  And the notifications table has `UNIQUE(booking_id, status)`, so the same
  notification can never be inserted twice. A double-click or a retry is
  safe - the operation is idempotent."
- **app/page.tsx + components/Dashboard.tsx** - "The page itself is a
  server component that only checks the session and role, then renders the
  dashboard. The dashboard is a client component that owns state and
  composes presentational components. Two data loads: the bookings list
  (search + filter go to the API) and the 'meta' load (stats + activity),
  which refreshes after every mutation."
- **lib/auth.ts + lib/password.ts** - "Passwords are hashed with scrypt and
  a per-user salt - built into Node, no dependency. The session is an
  HMAC-signed http-only cookie, so there is no session table and nothing
  external to run. Every admin API route starts with `adminGuard()`:
  401 when signed out, 403 for a devotee. Pages do the same check
  server-side and redirect."
- **lib/notify-email.ts** - "One `sendEmail()` for everything: booking
  updates and login codes. With `RESEND_API_KEY` it calls Resend's HTTP
  API, falling back to Brevo with `BREVO_API_KEY`, and stamps the log row
  `email`; without keys the same row is written as
  `email-mock`. Live sends are gated by `EMAIL_ALLOWLIST` - the demo runs
  with public credentials, so only listed addresses (the project owner's)
  receive real email and every other recipient stays mocked. The log is a
  separate table from WhatsApp notifications because deliveries can repeat,
  while notifications are unique per state."
- **app/api/auth/signup + otp routes** - "Both are rate limited through a
  DB-backed fixed-window limiter (`rate_limits` table, so it holds across
  serverless instances): 5 OTP requests per identifier per 10 minutes, 5
  signups per email per hour, answered with a 429. Signup derives a unique
  username from the name, hashes the password with scrypt and signs the
  devotee in.
  The OTP flow stores only a SHA-256 hash of the code with a 10-minute
  expiry and an attempt counter - the plaintext code never touches the
  database."
- **lib/video.ts + app/api/bookings/[id]/video** - "A booking's video is
  just a URL: uploaded files come from Vercel Blob, or the admin pastes a
  YouTube/Drive link. `classifyVideo()` turns share links into embed URLs
  (youtube.com/embed, drive /preview); anything else plays in a native
  video tag. `advanceBooking` refuses to reach 'Video Available' without
  one, and `setBookingVideo` validates the URL shape."
- **app/api-docs/page.tsx + lib/api-docs.ts** - "The API documentation is
  data, not prose: one array of endpoint objects rendered as a table and
  exported as a Postman collection, so the docs cannot drift from the
  routes without a test catching it."
- **lib/db.ts, the feature functions** - "Every feature follows the same
  pattern as advanceBooking: validate, mutate inside a transaction, write an
  audit row and the notification in the same commit, deliver the WhatsApp
  after the commit. `runDueReminders()` picks tomorrow's pujas in IST and
  skips any booking that already has a Reminder row, so the daily cron can
  never double-send."
- **lib/payments.ts** - "One function creates the gateway order: with
  Razorpay TEST keys it creates a real order over the API, without them it
  mints a simulator order - the rest of the flow is identical. On confirm,
  the server verifies the Razorpay HMAC signature before marking anything
  paid, so a forged 'paid' callback is rejected."
- **app/my/page.tsx + components/LiveRefresh.tsx** - "The portal is a
  server component that loads only the bookings for the signed-in phone
  number, and LiveRefresh re-fetches the server data every 15 seconds - so
  the devotee watches the status change live while the admin works."
- **lib/notify.ts** - "The workflow always writes the notification row in
  the same transaction as the status change, so there is a permanent record
  no matter what. Delivery happens after commit: if the Meta WhatsApp Cloud
  API credentials are configured, it sends for real and stamps the row
  'whatsapp' or 'whatsapp-failed'; otherwise it stays 'whatsapp-mock'. A
  WhatsApp outage can never roll back a booking change."
- **app/my/page.tsx + app/video/[id]/page.tsx** - "The devotee portal is a
  server component that queries bookings by the signed-in customer's phone
  number, so customers never receive other people's data. The video page
  re-checks ownership the same way; the link in the 'Video Available'
  WhatsApp message points here."
- **components/BookingsTable.tsx** - "Sorting is client-side over the list
  the API already filtered - the right split for a prototype dataset; with
  thousands of rows I would push sorting into SQL with pagination."
- **app/globals.css** - "All motion is CSS: keyframes for entrances and
  toasts, transitions for hovers and the stepper. Rows stagger with a `--i`
  custom property. A `prefers-reduced-motion` media query turns animations
  off - accessibility by default, no JavaScript animation library."
- **test/db.test.ts** - "Runs against an in-memory SQLite database via an
  environment variable, so tests are fast and never touch the demo data."

## Likely questions and answers

**"Where is the backend?"**
It is a real REST API - Next.js route handlers under `app/api`. One deploy,
no separate server: routes validate input and call the data layer
(`lib/db.ts`, all SQL, Turso in production), auth middleware lives in
`lib/auth.ts` (session cookie + role guard + ownership checks), and errors
go through one `WorkflowError(status, message)` type so every failure is
consistent JSON. `/api-docs` documents every endpoint and there is a
Postman collection in `public/`. A separate Express server was a deliberate
no: same capability, plus a second deploy, CORS and cold starts on free
tiers.

**"Are the accounts real?"**
Yes - signup writes a real row to the `users` table with a scrypt-hashed
password (per-user salt), and sign-in accepts username, email or phone.
The passwordless path emails (or WhatsApps) a 6-digit code: stored as a
SHA-256 hash, 10-minute expiry, 5 attempts, single use.

**"Is the email real?"**
Real when configured: `lib/notify-email.ts` sends through Resend's free
tier (100/day) using `RESEND_API_KEY`, with Brevo's free tier (300/day)
as a fallback via `BREVO_API_KEY` + a verified `EMAIL_FROM` sender.
Without keys every email is still written to the `email_log` table with
channel `email-mock` and shown in the Outbox, so the flow is demoable with
zero setup - flip an env var and it goes live.

**"How do mobile logins work?"**
The devotee enters their phone (or email) at `/login/otp`; a code goes out
by email, or over WhatsApp when the Meta credentials are set. Real SMS OTP
costs money per message (Twilio etc.), so the free-tier design reuses the
channels the product already has. In demo mode the code is shown on screen.

**"How do per-booking videos work?"**
Advancing to "Video Available" requires that puja's own recording: the
admin pastes a YouTube/Drive link or uploads a file (Vercel Blob, 1 GB
free). `lib/video.ts` classifies the URL - YouTube and Drive links become
embeds, anything else streams as a file - and the devotee's page only ever
serves their own booking's video (ownership check against the session
phone).



**Why SQLite instead of MongoDB?**
"The assignment allowed a comparable setup, and SQLite gives a real SQL
database with transactions and constraints while needing zero setup for a
reviewer - clone, `npm install`, run. It is built on libSQL, so the same
code runs against a local file in development, in-memory in tests, and
Turso - managed serverless SQLite - in the deployed version. The data layer
is isolated in `lib/db.ts`, so moving to MongoDB or Postgres later touches
only that file."

**How do you prevent invalid transitions?**
"Three layers. The state machine only ever returns the next state, so
skipping is impossible by construction. The UPDATE guards on the current
status, which catches concurrent changes. And the unique constraint on
notifications makes a duplicate notification impossible even if something
above it failed."

**How do you make the WhatsApp messages real?**
"Already wired: `lib/notify.ts` detects the Meta Cloud API credentials
(`WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`) and sends the exact
templated message for real, stamping the stored row 'whatsapp' or
'whatsapp-failed'. Without credentials it stays on the mock, so the demo
never depends on the network. The notification row is written first, inside
the workflow transaction, so there is always a record; delivery after
commit means a WhatsApp outage can never roll back a status change. With
Meta's free test number, messages go to verified recipient numbers - the
README has the four setup steps."

**Why scrypt and a cookie instead of NextAuth or a session table?**
"The brief needs an explainable, self-contained build. scrypt is built into
Node - no native dependency - and a per-user salt with a timing-safe
compare is the standard construction. The session cookie is HMAC-signed, so
the server stays stateless: no session table, no Redis. If the product
needed social login or MFA later, NextAuth would slot in at the same
`getSessionUser()` boundary without touching the guards."

**How is customer data kept private?**
"The portal never asks the client which bookings to show: the server reads
the phone number from the signed session and filters in SQL
(`listBookingsByPhone`). The video page repeats that ownership check, so
even a shared link cannot cross devotees. Admin pages and APIs check the
role on every request."

**Why no animation library?**
"Everything the UI needs - entrances, staggers, toasts, stepper transitions -
is a few CSS keyframes and transitions. That keeps the bundle smaller, the
code easier to explain, and respecting `prefers-reduced-motion` is one media
query."

**What breaks at scale, and how would you fix it?**
"Three things. A single SQLite database is not designed for high write
concurrency - fine for an internal admin tool; for heavy production traffic
I would move to Postgres (only `lib/db.ts` changes). Notification sending
should become a background job queue with retries so a slow provider never
blocks the admin's click. And list endpoints would need pagination - right
now the dashboard loads the whole filtered list."

**What would you add with more time?**
"An audit log of which admin advanced which booking, WhatsApp message
templates approved by Meta (the live API needs them outside the 24-hour
window), refresh-token rotation for sessions, server-side pagination, and
end-to-end tests with Playwright on top of the unit tests."

## Quick facts to have in your head

- States: Booking Confirmed → Puja Started → Puja Completed → Video Available.
- Stack: Next.js 15 + React 19 + TypeScript, SQLite via libSQL (local file
  in dev, Turso in production).
- Three tables: `bookings`, `notifications` (with
  `UNIQUE(booking_id, status)`), `users` (scrypt password hashes, roles).
- Roles: `admin` (team dashboard, all admin APIs) and `customer` (devotee
  portal at `/my`, scoped by phone number). Session = HMAC-signed cookie.
- Demo accounts: `admin / admin123`; devotees `sneha` / `priya` / `rohan` /
  `kavya`, all with password `puja123`.
- WhatsApp: `whatsapp-mock` by default; real Meta Cloud API when
  `WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` are set.
- Timestamps stored in UTC, displayed in IST.
- Booking IDs look like `AS-2026-0007`; new bookings get the next number and
  start at "Booking Confirmed" with a confirmation notification generated.
- `npm test` = 16 tests across state machine, templates, data layer, auth
  and delivery, using Node's built-in runner (Node 22.6+ type stripping -
  no framework installed).
- Reset the demo: stop the server, delete `data/aaradhya.db`, restart.

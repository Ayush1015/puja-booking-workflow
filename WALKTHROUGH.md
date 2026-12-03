# Walkthrough - Booking Workflow & Notifications (Option 3)

Prepared for the evaluation round. Read this once before the demo; everything
here matches the code exactly.

## The 60-second pitch

"This is a booking workflow system for puja bookings, with two sign-in
roles: the Aaradhya Setu team gets the admin dashboard, and devotees get a
portal showing only their own pujas. A booking moves through four states -
Booking Confirmed, Puja Started, Puja Completed, Video Available - and only
in that order. The admin dashboard lists bookings with search, status
filters, sorting and stat cards, and each row has one action: advance to
the next state. Every advance does two things atomically in one database
transaction: it updates the booking's status and generates a WhatsApp
notification from a template, with the devotee's name, puja name and
booking ID filled in. Notifications are stored, so each booking has a full
history; there is a WhatsApp-style outbox page for the team, and the
devotee sees the same messages in their portal. Delivery is real when Meta
Cloud API credentials are configured and mocked otherwise - the workflow
never depends on the network. When a booking reaches Video Available, the
message links to the puja video page, private to that devotee. The state
machine, templates, data layer, auth and delivery fallback are covered by
unit tests that run with `npm test`."

## Demo script (about 5 minutes)

1. `npm install`, then `npm run dev`, open http://localhost:3000: it
   redirects to the login page. Point out the two roles and the demo
   accounts listed on the card.
2. Sign in as `admin / admin123`. Show the dashboard: stat cards on top
   (totals, revenue, per-state counts), 8 seeded bookings. Use the search
   box, the status filter chips, and click a column header (Devotee, Date,
   Amount) to sort.
3. Click "New booking", fill the form, submit: the toast confirms, the stat
   cards tick up, the new booking appears, and the activity feed shows the
   confirmation notification.
4. Click a booking to open the details dialog: the workflow stepper shows
   progress, and the notification history shows messages sent so far.
5. Click "Advance to ..." (in the dialog or the table). Point at the toast,
   the updated stepper and badge, the new entry in the notification history,
   and the activity feed updating.
6. Open "WhatsApp Outbox" in the nav: chat-style bubbles per booking, newest
   first. In demo mode the channel is `whatsapp-mock`; with Meta credentials
   set, the same messages go out over the real Cloud API (README section).
7. Try to advance a booking already at "Video Available": the table shows
   "Workflow complete" plus a "Watch video" link - open it: the puja video
   page plays the recording (a self-hosted sample file in this demo).
8. Sign out, sign in as a devotee - `sneha / puja123`. The portal (`/my`)
   shows only her bookings: live stepper, the WhatsApp messages she
   received, and a "Watch your puja video" button on the completed one.
   Try opening another devotee's video URL directly: a privacy notice
   appears instead of the player. Try the admin URL `/` as a devotee: it
   redirects back to `/my`.
9. Optional, strong closer: `npm test` - 16 tests covering the state
   machine, the template requirements, the database transitions (including
   idempotency), password hashing, role scoping and the WhatsApp mock
   fallback.
10. Optional: show the API directly -
    `curl -X POST http://localhost:3000/api/bookings/AS-2026-0007/advance`
    (needs the admin session cookie).

## Architecture

```
Browser (React 19, Next.js 15 App Router)
  /login           -> one sign-in page, two roles (admin team / devotee)
  /                -> admin dashboard: StatsBar, BookingsTable, ActivityFeed,
                      BookingModal, NewBookingModal (components/)
  /my              -> devotee portal: own bookings, stepper, messages, video
  /video/:id       -> puja video page (private to that devotee + the team)
  /outbox          -> mock WhatsApp outbox (chat bubbles, admin only)
        |
        v  fetch JSON
Next.js API routes (Node runtime) - admin routes guarded by role
  GET  /api/bookings?q=&status=        list + search + filter
  POST /api/bookings                   create booking (+ confirmation notification)
  GET  /api/bookings/:id               details + notification history
  POST /api/bookings/:id/advance       the workflow transition
  GET  /api/notifications?booking_id=  history
  GET  /api/stats                      totals for the stat cards
  POST /api/auth/login, /api/auth/logout
        |
        v
lib/workflow.ts   state machine: the four states as one ordered list
lib/templates.ts  one message template per state
lib/notify.ts     delivery: real Meta WhatsApp Cloud API when configured,
                  mock otherwise
lib/auth.ts       HMAC-signed session cookie, login, role guards
lib/password.ts   scrypt password hashing (per-user salt)
lib/db.ts         SQLite via libSQL: schema, seed, queries, advanceBooking()
lib/format.ts     rupee/date/time formatting helpers

test/             node:test unit tests (no framework to install)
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

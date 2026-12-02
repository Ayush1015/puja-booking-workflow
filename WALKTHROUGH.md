# Walkthrough - Booking Workflow & Notifications (Option 3)

Prepared for the evaluation round. Read this once before the demo; everything
here matches the code exactly.

## The 60-second pitch

"This is a booking workflow system for puja bookings. A booking moves through
four states - Booking Confirmed, Puja Started, Puja Completed, Video Available -
and only in that order. The admin dashboard lists bookings with search,
status filters, sorting and stat cards, and each row has one action: advance
to the next state. Every advance does two things atomically in one database
transaction: it updates the booking's status and generates a WhatsApp
notification from a template, with the devotee's name, puja name and booking
ID filled in. Notifications are stored, so each booking has a full history;
there is a WhatsApp-style outbox page showing every message the system would
have sent, and a recent-notifications feed on the dashboard. WhatsApp is
mocked behind a channel field, so plugging in the real WhatsApp Cloud API
later changes only the delivery step, not the workflow. The state machine,
templates and data layer are covered by unit tests that run with `npm test`."

## Demo script (about 4 minutes)

1. `npm install`, then `npm run dev`, open http://localhost:3000.
2. Show the dashboard: stat cards on top (totals, revenue, per-state counts),
   8 seeded bookings. Use the search box, the status filter chips, and click
   a column header (Devotee, Date, Amount) to sort.
3. Click "New booking", fill the form, submit: the toast confirms, the stat
   cards tick up, the new booking appears, and the activity feed shows the
   confirmation notification.
4. Click a booking to open the details dialog: the workflow stepper shows
   progress, and the notification history shows messages sent so far.
5. Click "Advance to ..." (in the dialog or the table). Point at the toast,
   the updated stepper and badge, the new entry in the notification history,
   and the activity feed updating.
6. Open "WhatsApp Outbox" in the nav: chat-style bubbles per booking, newest
   first. No real API is called; the channel is `whatsapp-mock`.
7. Try to advance a booking already at "Video Available": the table shows
   "Workflow complete" and the API returns 409.
8. Optional, strong closer: `npm test` - 11 tests covering the state
   machine, the template requirements and the database transitions,
   including the idempotency guarantees.
9. Optional: show the API directly -
   `curl -X POST http://localhost:3000/api/bookings/AS-2026-0007/advance`.

## Architecture

```
Browser (React 19, Next.js 15 App Router)
  /                -> dashboard: StatsBar, BookingsTable, ActivityFeed,
                      BookingModal, NewBookingModal (components/)
  /outbox          -> mock WhatsApp outbox (chat bubbles)
        |
        v  fetch JSON
Next.js API routes (Node runtime)
  GET  /api/bookings?q=&status=        list + search + filter
  POST /api/bookings                   create booking (+ confirmation notification)
  GET  /api/bookings/:id               details + notification history
  POST /api/bookings/:id/advance       the workflow transition
  GET  /api/notifications?booking_id=  history
  GET  /api/stats                      totals for the stat cards
        |
        v
lib/workflow.ts   state machine: the four states as one ordered list
lib/templates.ts  one message template per state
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
- **app/page.tsx** - "The dashboard is a client component that owns state
  and composes presentational components. Two data loads: the bookings list
  (search + filter go to the API) and the 'meta' load (stats + activity),
  which refreshes after every mutation."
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

**How would you make the WhatsApp messages real?**
"Replace the mock channel with the WhatsApp Business Cloud API: after the
transaction commits, enqueue the message and send it to the devotee's phone.
I would keep writing to the notifications table first so there is always a
record, and mark delivery status asynchronously."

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
"Admin authentication, a real WhatsApp provider behind the channel
abstraction, an audit log of who advanced which booking, server-side
pagination, and end-to-end tests with Playwright on top of the unit tests."

## Quick facts to have in your head

- States: Booking Confirmed → Puja Started → Puja Completed → Video Available.
- Stack: Next.js 15 + React 19 + TypeScript, SQLite via libSQL (local file
  in dev, Turso in production).
- Two tables: `bookings`, `notifications` (with `UNIQUE(booking_id, status)`).
- Timestamps stored in UTC, displayed in IST.
- Booking IDs look like `AS-2026-0007`; new bookings get the next number and
  start at "Booking Confirmed" with a confirmation notification generated.
- `npm test` = 11 tests across state machine, templates and data layer, using
  Node's built-in runner (Node 22.6+ type stripping - no framework installed).
- Reset the demo: stop the server, delete `data/aaradhya.db`, restart.

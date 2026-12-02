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
- **Mock WhatsApp** - channel is `whatsapp-mock`; messages are rendered and
  stored but no external API is called.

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
- **Unit tests** - `npm test` runs 11 tests over the state machine, the
  templates and the database layer (including the idempotency guarantees)
  using Node's built-in test runner - no test framework to install.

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
npm run dev     # http://localhost:3000
npm test        # 11 unit tests
```

The database is created and seeded with 8 sample bookings on first run. For a
production build: `npm run build && npm start`. To reset the demo data, stop
the server and delete `data/aaradhya.db`.

## Deploy (Vercel + Turso)

The app deploys to Vercel as-is. Storage is configured with two environment
variables:

| Variable | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | `libsql://<your-database>.turso.io` |
| `TURSO_AUTH_TOKEN` | database auth token from the Turso dashboard |

Without them the app falls back to the local SQLite file, which is exactly
what you want for local development.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/bookings?q=&status=` | List bookings, optional search + status filter |
| POST | `/api/bookings` | Create a booking (starts at "Booking Confirmed", confirmation notification generated) |
| GET | `/api/bookings/:id` | Booking details + its notification history |
| POST | `/api/bookings/:id/advance` | Move one step forward; returns updated booking + the notification created |
| GET | `/api/notifications?booking_id=` | Notification history (all, or one booking) |
| GET | `/api/stats` | Totals for the stat cards |

Example:

```bash
curl -X POST http://localhost:3000/api/bookings/AS-2026-0001/advance
```

Errors: `404` unknown booking, `409` already at the final state (or a
concurrent change), `400` invalid create payload.

## Project structure

```
app/
  page.tsx                Admin dashboard (composes the components below)
  outbox/page.tsx         Mock WhatsApp outbox (chat-bubble view)
  api/bookings/...        REST endpoints (list/create, details, advance)
  api/notifications/...   Notification history endpoint
  api/stats/...           Dashboard totals endpoint
components/
  BookingsTable.tsx       Sortable table with the advance action
  BookingModal.tsx        Details dialog: stepper, facts, history, advance
  NewBookingModal.tsx     Validated create-booking form
  StatsBar.tsx            Stat cards (with skeleton loading)
  ActivityFeed.tsx        Recent notifications
  StatusBadge.tsx, Toast.tsx
lib/
  workflow.ts             The state machine (ordered states, nextStatus)
  templates.ts            Notification templates (one per state)
  db.ts                   SQLite schema, seed data, queries, advanceBooking()
  format.ts               ₹/date/time formatting helpers
  types.ts                Shared domain types
test/
  workflow.test.ts        State machine
  templates.test.ts       Template requirements (name, puja, booking ID)
  db.test.ts              Data layer, incl. full chain + 409/404 + idempotency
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
- **Channel field on notifications** - today's value is `whatsapp-mock`;
  swapping in the real WhatsApp Cloud API later only changes the delivery
  step, not the workflow or templates.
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

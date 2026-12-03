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

Demo accounts (seeded): `admin / admin123` for the team, and devotees
`sneha`, `priya`, `rohan`, `kavya` with password `puja123`. Passwords are
hashed with scrypt (per-user salt); sessions are HMAC-signed http-only
cookies - no external auth service, nothing to install.

The puja video itself lives at `/video/<booking-id>`: an in-app page that
plays the booking's recording (a self-hosted sample file in this demo). The
"Video Available" WhatsApp message links straight to it.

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
- **Unit tests** - `npm test` runs 16 tests over the state machine, the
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
| `AUTH_SECRET` | any random string; signs the session cookies |
| `NEXT_PUBLIC_APP_URL` | e.g. `https://your-app.vercel.app` - makes WhatsApp message links absolute |

Without the Turso variables the app falls back to the local SQLite file,
which is exactly what you want for local development.

## Going live with real WhatsApp

By default every notification is stored with channel `whatsapp-mock` and no
message leaves the app. To send real WhatsApp messages via Meta's WhatsApp
Cloud API (free test number, no paid service):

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

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/bookings?q=&status=` | List bookings, optional search + status filter |
| POST | `/api/bookings` | Create a booking (starts at "Booking Confirmed", confirmation notification generated) |
| GET | `/api/bookings/:id` | Booking details + its notification history |
| POST | `/api/bookings/:id/advance` | Move one step forward; returns updated booking + the notification created |
| GET | `/api/notifications?booking_id=` | Notification history (all, or one booking) |
| GET | `/api/stats` | Totals for the stat cards |
| POST | `/api/auth/login` | Verify credentials, set the session cookie |
| POST | `/api/auth/logout` | Clear the session cookie |

All `/api/bookings`, `/api/notifications` and `/api/stats` routes require an
admin session (`401` signed out, `403` for customers).

Example:

```bash
curl -X POST http://localhost:3000/api/bookings/AS-2026-0001/advance
```

Errors: `404` unknown booking, `409` already at the final state (or a
concurrent change), `400` invalid create payload.

## Project structure

```
app/
  page.tsx                Admin dashboard guard -> components/Dashboard.tsx
  login/page.tsx          Shared sign-in for both roles
  my/page.tsx             Devotee portal (own bookings, status, messages, video)
  video/[id]/page.tsx     Puja video page (private to the devotee + team)
  outbox/page.tsx         Mock WhatsApp outbox guard -> components/Outbox.tsx
  api/bookings/...        REST endpoints (list/create, details, advance)
  api/notifications/...   Notification history endpoint
  api/stats/...           Dashboard totals endpoint
  api/auth/...            Login / logout endpoints
components/
  Dashboard.tsx           Admin dashboard (table, dialogs, stats, activity)
  BookingsTable.tsx       Sortable table with advance + watch-video actions
  BookingModal.tsx        Details dialog: stepper, facts, history, advance
  NewBookingModal.tsx     Validated create-booking form
  Outbox.tsx              WhatsApp-style outbox (chat bubbles)
  StatsBar.tsx, ActivityFeed.tsx, StatusBadge.tsx, Toast.tsx, UserMenu.tsx
lib/
  workflow.ts             The state machine (ordered states, nextStatus)
  templates.ts            Notification templates (one per state)
  notify.ts               Delivery: real WhatsApp Cloud API or mock fallback
  auth.ts                 Sessions (HMAC cookie), login, role guards
  password.ts             scrypt password hashing
  db.ts                   SQLite schema, seed data, queries, advanceBooking()
  format.ts               ₹/date/time formatting helpers
  types.ts                Shared domain types
public/videos/            Sample puja recording for the video page
test/
  workflow.test.ts        State machine
  templates.test.ts       Template requirements (name, puja, booking ID, links)
  db.test.ts              Data layer, incl. full chain + 409/404 + idempotency
  auth.test.ts            Password hashing, seeded roles, portal scoping, mock fallback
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

import { createClient, type Client } from "@libsql/client";
import fs from "fs";
import path from "path";
import type { Booking, BookingStatus, Notification, User } from "./types";
import { WORKFLOW, nextStatus } from "./workflow.ts";
import { renderNotification } from "./templates.ts";
import { hashPassword } from "./password.ts";
import { deliver } from "./notify.ts";

// Storage is libSQL (SQLite dialect) everywhere:
//   - local dev: a plain SQLite file at ./data/aaradhya.db ("file:" URL)
//   - tests: ":memory:"
//   - production: a Turso database (libsql:// URL + auth token env vars)
// Same code, same SQL, no external service to install for local development.
const DB_URL =
  process.env.TURSO_DATABASE_URL ??
  process.env.AARADHYA_DB_URL ??
  `file:${path.join(process.cwd(), "data", "aaradhya.db")}`;

// Next.js dev mode re-imports modules on hot reload; cache the client promise
// on globalThis so schema setup and seeding run only once per process.
const globalForDb = globalThis as unknown as { __dbp?: Promise<Client> };

/** Error carrying an HTTP status so API routes can map failures cleanly. */
export class WorkflowError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const CHANNEL = "whatsapp-mock";

// libSQL returns generic row objects; these mappers make the domain types
// explicit (and normalize integers, which can arrive as bigint over HTTP).
function toBooking(row: Record<string, unknown>): Booking {
  return {
    id: String(row.id),
    devotee_name: String(row.devotee_name),
    phone: String(row.phone),
    puja_name: String(row.puja_name),
    booking_date: String(row.booking_date),
    amount: Number(row.amount),
    status: row.status as BookingStatus,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function toNotification(row: Record<string, unknown>): Notification {
  return {
    id: Number(row.id),
    booking_id: String(row.booking_id),
    status: row.status as BookingStatus,
    channel: String(row.channel),
    recipient_phone: String(row.recipient_phone),
    message: String(row.message),
    created_at: String(row.created_at),
  };
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS bookings (
    id           TEXT PRIMARY KEY,
    devotee_name TEXT NOT NULL,
    phone        TEXT NOT NULL,
    puja_name    TEXT NOT NULL,
    booking_date TEXT NOT NULL,
    amount       INTEGER NOT NULL,
    status       TEXT NOT NULL,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id      TEXT NOT NULL REFERENCES bookings(id),
    status          TEXT NOT NULL,
    channel         TEXT NOT NULL,
    recipient_phone TEXT NOT NULL,
    message         TEXT NOT NULL,
    created_at      TEXT NOT NULL,
    -- One notification per booking per state: makes "advance" idempotent.
    UNIQUE (booking_id, status)
  );

  CREATE TABLE IF NOT EXISTS users (
    username      TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    phone         TEXT,
    role          TEXT NOT NULL, -- "admin" | "customer"
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL
  );
`;

interface SeedRow {
  id: string;
  devotee: string;
  phone: string;
  puja: string;
  date: string;
  amount: number;
  status: BookingStatus;
}

const SEED: SeedRow[] = [
  { id: "AS-2026-0001", devotee: "Rohan Sharma",  phone: "+919830112233", puja: "Rudrabhishek",          date: "2026-12-04", amount: 2100, status: "Booking Confirmed" },
  { id: "AS-2026-0002", devotee: "Priya Verma",   phone: "+919811445566", puja: "Satyanarayan Puja",     date: "2026-12-05", amount: 5100, status: "Puja Started" },
  { id: "AS-2026-0003", devotee: "Amit Patel",    phone: "+919876778899", puja: "Ganesh Puja",           date: "2026-12-03", amount: 1100, status: "Puja Completed" },
  { id: "AS-2026-0004", devotee: "Sneha Iyer",    phone: "+919445667788", puja: "Navagraha Shanti",      date: "2026-12-06", amount: 7500, status: "Video Available" },
  { id: "AS-2026-0005", devotee: "Vikram Singh",  phone: "+919122334455", puja: "Maha Mrityunjaya Jaap", date: "2026-12-04", amount: 3100, status: "Booking Confirmed" },
  { id: "AS-2026-0006", devotee: "Ananya Das",    phone: "+919633221100", puja: "Durga Saptashati Path", date: "2026-12-07", amount: 4500, status: "Puja Started" },
  { id: "AS-2026-0007", devotee: "Rahul Mehta",   phone: "+919700112244", puja: "Lakshmi Puja",          date: "2026-12-05", amount: 2500, status: "Booking Confirmed" },
  { id: "AS-2026-0008", devotee: "Kavya Nair",    phone: "+919847556600", puja: "Hanuman Chalisa Path",  date: "2026-12-03", amount: 900,  status: "Puja Completed" },
];

async function seedIfEmpty(db: Client): Promise<void> {
  const count = await db.execute("SELECT COUNT(*) AS n FROM bookings");
  if (Number(count.rows[0].n) > 0) return;

  const base = new Date("2026-12-01T09:00:00+05:30").getTime();
  const statements: { sql: string; args: (string | number)[] }[] = [];

  SEED.forEach((row, i) => {
    const createdAt = new Date(base + i * 3600_000).toISOString();
    statements.push({
      sql: `INSERT INTO bookings (id, devotee_name, phone, puja_name, booking_date, amount, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [row.id, row.devotee, row.phone, row.puja, row.date, row.amount, row.status, createdAt, createdAt],
    });

    // Backfill the notification history for every state the booking has
    // already passed through, so the demo data tells a coherent story.
    const booking: Booking = {
      id: row.id,
      devotee_name: row.devotee,
      phone: row.phone,
      puja_name: row.puja,
      booking_date: row.date,
      amount: row.amount,
      status: row.status,
      created_at: createdAt,
      updated_at: createdAt,
    };
    const reached = WORKFLOW.slice(0, WORKFLOW.indexOf(row.status) + 1);
    reached.forEach((status, step) => {
      const ts = new Date(base + i * 3600_000 + step * 1800_000).toISOString();
      statements.push({
        sql: `INSERT INTO notifications (booking_id, status, channel, recipient_phone, message, created_at)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [row.id, status, CHANNEL, row.phone, renderNotification({ ...booking, status }, status), ts],
      });
    });
  });

  await db.batch(statements, "write");
}

// Demo accounts. Admin runs the workflow dashboard; each customer sees only
// the bookings made with their phone number. (Demo data, not real people.)
const SEED_USERS: { username: string; name: string; phone: string | null; role: "admin" | "customer"; password: string }[] = [
  { username: "admin", name: "Aaradhya Setu Admin", phone: null,            role: "admin",    password: "admin123" },
  { username: "rohan", name: "Rohan Sharma",        phone: "+919830112233", role: "customer", password: "puja123" },
  { username: "priya", name: "Priya Verma",         phone: "+919811445566", role: "customer", password: "puja123" },
  { username: "sneha", name: "Sneha Iyer",          phone: "+919445667788", role: "customer", password: "puja123" },
  { username: "kavya", name: "Kavya Nair",          phone: "+919847556600", role: "customer", password: "puja123" },
];

async function seedUsersIfEmpty(db: Client): Promise<void> {
  const count = await db.execute("SELECT COUNT(*) AS n FROM users");
  if (Number(count.rows[0].n) > 0) return;
  const now = new Date().toISOString();
  await db.batch(
    SEED_USERS.map((u) => ({
      sql: `INSERT INTO users (username, name, phone, role, password_hash, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [u.username, u.name, u.phone, u.role, hashPassword(u.password), now],
    })),
    "write"
  );
}

export function getDb(): Promise<Client> {
  if (!globalForDb.__dbp) {
    globalForDb.__dbp = (async () => {
      if (DB_URL.startsWith("file:")) {
        fs.mkdirSync(path.dirname(DB_URL.slice(5)), { recursive: true });
      }
      const db = createClient({
        url: DB_URL,
        authToken: process.env.TURSO_AUTH_TOKEN,
      });
      await db.executeMultiple(SCHEMA);
      await seedIfEmpty(db);
      await seedUsersIfEmpty(db);
      return db;
    })();
  }
  return globalForDb.__dbp;
}

// ---------------------------------------------------------------- queries

export async function listBookings(
  query: { q?: string; status?: string } = {}
): Promise<Booking[]> {
  const db = await getDb();
  const clauses: string[] = [];
  const args: string[] = [];

  if (query.q) {
    clauses.push("(id LIKE ? OR devotee_name LIKE ? OR puja_name LIKE ?)");
    const like = `%${query.q}%`;
    args.push(like, like, like);
  }
  if (query.status && (WORKFLOW as string[]).includes(query.status)) {
    clauses.push("status = ?");
    args.push(query.status);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const result = await db.execute({
    sql: `SELECT * FROM bookings ${where} ORDER BY booking_date ASC, id ASC`,
    args,
  });
  return result.rows.map((r) => toBooking(r as unknown as Record<string, unknown>));
}

export async function getUserByUsername(username: string): Promise<User | null> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM users WHERE username = ?",
    args: [username],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    username: String(row.username),
    name: String(row.name),
    phone: row.phone === null ? null : String(row.phone),
    role: row.role as User["role"],
    password_hash: String(row.password_hash),
    created_at: String(row.created_at),
  };
}

/** The customer portal lists only the bookings made with this phone number. */
export async function listBookingsByPhone(phone: string): Promise<Booking[]> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM bookings WHERE phone = ? ORDER BY booking_date ASC, id ASC",
    args: [phone],
  });
  return result.rows.map((r) => toBooking(r as unknown as Record<string, unknown>));
}

export async function getBooking(id: string): Promise<Booking | null> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM bookings WHERE id = ?",
    args: [id],
  });
  const row = result.rows[0];
  return row ? toBooking(row as unknown as Record<string, unknown>) : null;
}

/** Dashboard totals: booking counts per state and overall revenue. */
export async function getStats(): Promise<{
  total: number;
  revenue: number;
  byStatus: Record<BookingStatus, number>;
}> {
  const db = await getDb();
  const rows = await db.execute(
    "SELECT status, COUNT(*) AS n FROM bookings GROUP BY status"
  );
  const revenue = await db.execute(
    "SELECT COALESCE(SUM(amount), 0) AS amt FROM bookings"
  );

  const byStatus = Object.fromEntries(
    WORKFLOW.map((s) => [s, 0])
  ) as Record<BookingStatus, number>;
  let total = 0;
  for (const r of rows.rows) {
    byStatus[r.status as BookingStatus] = Number(r.n);
    total += Number(r.n);
  }
  return { total, revenue: Number(revenue.rows[0].amt), byStatus };
}

export async function listNotifications(
  bookingId?: string
): Promise<Notification[]> {
  const db = await getDb();
  const result = bookingId
    ? await db.execute({
        sql: "SELECT * FROM notifications WHERE booking_id = ? ORDER BY created_at ASC, id ASC",
        args: [bookingId],
      })
    : await db.execute(
        "SELECT * FROM notifications ORDER BY created_at DESC, id DESC"
      );
  return result.rows.map((r) =>
    toNotification(r as unknown as Record<string, unknown>)
  );
}

export async function createBooking(input: {
  devotee_name: string;
  phone: string;
  puja_name: string;
  booking_date: string;
  amount: number;
}): Promise<Booking> {
  const db = await getDb();
  const year = new Date().getFullYear();
  const count = await db.execute({
    sql: "SELECT COUNT(*) AS n FROM bookings WHERE id LIKE ?",
    args: [`AS-${year}-%`],
  });
  const id = `AS-${year}-${String(Number(count.rows[0].n) + 1).padStart(4, "0")}`;
  const now = new Date().toISOString();

  const booking: Booking = {
    id,
    devotee_name: input.devotee_name,
    phone: input.phone,
    puja_name: input.puja_name,
    booking_date: input.booking_date,
    amount: input.amount,
    status: "Booking Confirmed",
    created_at: now,
    updated_at: now,
  };

  // Insert the booking and its confirmation notification atomically.
  await db.batch(
    [
      {
        sql: `INSERT INTO bookings (id, devotee_name, phone, puja_name, booking_date, amount, status, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, input.devotee_name, input.phone, input.puja_name, input.booking_date, input.amount, "Booking Confirmed", now, now],
      },
      {
        sql: `INSERT INTO notifications (booking_id, status, channel, recipient_phone, message, created_at)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [id, "Booking Confirmed", CHANNEL, input.phone, renderNotification(booking, "Booking Confirmed"), now],
      },
    ],
    "write"
  );
  // Deliver the confirmation (real WhatsApp when configured, else mock).
  const inserted = await db.execute({
    sql: "SELECT * FROM notifications WHERE booking_id = ? AND status = ?",
    args: [id, "Booking Confirmed"],
  });
  await deliver(
    db,
    toNotification(inserted.rows[0] as unknown as Record<string, unknown>)
  );
  return booking;
}

/**
 * Move a booking one step forward in the workflow and record the
 * notification for the new state. The whole step runs in one transaction:
 * the UPDATE guards on the status we read, and the notifications table has
 * UNIQUE(booking_id, status), so a duplicate click or retry can never skip a
 * state or send the same message twice.
 */
export async function advanceBooking(id: string): Promise<{
  booking: Booking;
  notification: Notification;
}> {
  const db = await getDb();
  const tx = await db.transaction("write");
  try {
    const current = await tx.execute({
      sql: "SELECT * FROM bookings WHERE id = ?",
      args: [id],
    });
    if (current.rows.length === 0) {
      throw new WorkflowError(404, `Booking ${id} not found`);
    }
    const booking = toBooking(
      current.rows[0] as unknown as Record<string, unknown>
    );

    const next = nextStatus(booking.status);
    if (!next) {
      throw new WorkflowError(
        409,
        `Booking ${id} is already at the final state ("${booking.status}")`
      );
    }

    const now = new Date().toISOString();
    const update = await tx.execute({
      sql: "UPDATE bookings SET status = ?, updated_at = ? WHERE id = ? AND status = ?",
      args: [next, now, id, booking.status],
    });
    if (Number(update.rowsAffected) !== 1) {
      // Someone else moved it between our read and write; treat as a conflict.
      throw new WorkflowError(
        409,
        `Booking ${id} changed concurrently; refresh and retry`
      );
    }

    const updated: Booking = { ...booking, status: next, updated_at: now };
    const message = renderNotification(updated, next);
    const insert = await tx.execute({
      sql: `INSERT INTO notifications (booking_id, status, channel, recipient_phone, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [id, next, CHANNEL, booking.phone, message, now],
    });

    const notifRow = await tx.execute({
      sql: "SELECT * FROM notifications WHERE id = ?",
      args: [Number(insert.lastInsertRowid)],
    });

    await tx.commit();
    // Deliver after commit: network I/O never blocks the workflow, and a
    // WhatsApp failure can never roll back a confirmed status change.
    const notification = await deliver(
      db,
      toNotification(notifRow.rows[0] as unknown as Record<string, unknown>)
    );
    return { booking: updated, notification };
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

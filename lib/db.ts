import { createHash } from "crypto";
import { createClient, type Client } from "@libsql/client";
import fs from "fs";
import path from "path";
import type {
  AnyStatus,
  Assignment,
  AuditEntry,
  Booking,
  BookingStatus,
  ChangeRequest,
  Notification,
  NotificationKind,
  Payment,
  Priest,
  Rating,
  User,
} from "./types";
import { WORKFLOW, nextStatus } from "./workflow.ts";
import { renderNotification, templateParams } from "./templates.ts";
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
    video_url: row.video_url == null ? null : String(row.video_url),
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
    template_params:
      row.template_params == null ? null : String(row.template_params),
    wa_message_id: row.wa_message_id == null ? null : String(row.wa_message_id),
    wa_status: row.wa_status == null ? null : String(row.wa_status),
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
    video_url    TEXT, -- the booking's own puja recording (link or upload)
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
    -- Meta Cloud API: the approved template's positional parameters (JSON),
    -- the wamid Meta returned, and the delivery state its webhook reported.
    template_params TEXT,
    wa_message_id   TEXT,
    wa_status       TEXT,
    -- One notification per booking per state: makes "advance" idempotent.
    UNIQUE (booking_id, status)
  );

  -- One row per devotee phone that has messaged the WhatsApp Business number.
  -- Meta only allows free-form text for 24 hours after the last inbound
  -- message, so this is what tells the sender which path is legal.
  CREATE TABLE IF NOT EXISTS whatsapp_threads (
    phone           TEXT PRIMARY KEY,
    last_inbound_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    username      TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT,
    phone         TEXT,
    role          TEXT NOT NULL, -- "admin" | "customer"
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL
  );

  -- One active OTP per identifier (email or phone), for passwordless login.
  CREATE TABLE IF NOT EXISTS otp_codes (
    identifier TEXT PRIMARY KEY, -- email address or phone (E.164-ish)
    code_hash  TEXT NOT NULL,
    channel    TEXT NOT NULL, -- how it was (mock-)delivered
    expires_at TEXT NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  -- Every email the system sends (or would send), real or mock.
  CREATE TABLE IF NOT EXISTS email_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id TEXT, -- null for non-booking mail (e.g. OTP)
    recipient  TEXT NOT NULL,
    subject    TEXT NOT NULL,
    message    TEXT NOT NULL,
    channel    TEXT NOT NULL, -- "email" | "email-mock" | "email-failed"
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS priests (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    phone      TEXT NOT NULL,
    specialty  TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  -- One active priest assignment per booking (re-assign = replace).
  CREATE TABLE IF NOT EXISTS assignments (
    booking_id  TEXT PRIMARY KEY REFERENCES bookings(id),
    priest_id   INTEGER NOT NULL REFERENCES priests(id),
    assigned_at TEXT NOT NULL
  );

  -- Every state change and admin/customer action, for the audit page.
  CREATE TABLE IF NOT EXISTS audit_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id TEXT NOT NULL,
    action     TEXT NOT NULL,
    actor      TEXT NOT NULL,
    details    TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id                 TEXT PRIMARY KEY,
    booking_id         TEXT NOT NULL UNIQUE REFERENCES bookings(id),
    amount             INTEGER NOT NULL,
    status             TEXT NOT NULL, -- "created" | "paid" | "failed"
    method             TEXT,
    gateway            TEXT NOT NULL, -- "razorpay" | "razorpay-test-sim"
    gateway_order_id   TEXT,
    gateway_payment_id TEXT,
    created_at         TEXT NOT NULL,
    paid_at            TEXT
  );

  CREATE TABLE IF NOT EXISTS ratings (
    booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
    stars      INTEGER NOT NULL,
    comment    TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS requests (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id  TEXT NOT NULL REFERENCES bookings(id),
    type        TEXT NOT NULL, -- "reschedule" | "cancel"
    new_date    TEXT,
    reason      TEXT,
    status      TEXT NOT NULL DEFAULT 'pending', -- pending|approved|rejected
    created_at  TEXT NOT NULL,
    resolved_at TEXT
  );

  CREATE TABLE IF NOT EXISTS rate_limits (
    bucket       TEXT PRIMARY KEY,
    count        INTEGER NOT NULL,
    window_start TEXT NOT NULL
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

// Devotional demo videos matched to each seed puja (public, embeddable
// YouTube links - verified live). Used for the seeded "Video Available"
// booking and suggested in the admin attach flow.
const SEED_VIDEOS: Record<string, string> = {
  "Rudrabhishek":          "https://www.youtube.com/watch?v=wTmQzYeC35I", // Complete Rudrabhishek, Kashi
  "Satyanarayan Puja":     "https://www.youtube.com/watch?v=SzQy5kCiJT4", // Satyanarayan Katha with Aarti
  "Ganesh Puja":           "https://www.youtube.com/watch?v=Yuex2EnsGiY", // Jai Ganesh Deva Aarti - Anuradha Paudwal
  "Navagraha Shanti":      "https://www.youtube.com/watch?v=JAlIgPcC7WQ", // Navagraha Stotram with lyrics
  "Maha Mrityunjaya Jaap": "https://www.youtube.com/watch?v=XXRcHfrL7SQ", // Mahamrityunjaya Mantra 108 times
  "Durga Saptashati Path": "https://www.youtube.com/watch?v=442ewPgXHQ0", // Aigiri Nandini - Rajalakshmee Sanjay
  "Lakshmi Puja":          "https://www.youtube.com/watch?v=u8b7TnmZ8J4", // Om Jai Lakshmi Mata Aarti - Anuradha Paudwal
  "Hanuman Chalisa Path":  "https://www.youtube.com/watch?v=AETFvQonfV8", // Shree Hanuman Chalisa - Gulshan Kumar / Hariharan
};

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
      video_url: row.status === "Video Available" ? SEED_VIDEOS[row.puja] ?? null : null,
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
const SEED_USERS: { username: string; name: string; email: string | null; phone: string | null; role: "admin" | "customer"; password: string }[] = [
  { username: "admin", name: "Aaradhya Setu Admin", email: "team@aaradhyasetu.example",    phone: null,            role: "admin",    password: "admin123" },
  { username: "rohan", name: "Rohan Sharma",        email: "rohan.sharma@example.com",     phone: "+919830112233", role: "customer", password: "puja123" },
  { username: "priya", name: "Priya Verma",         email: "priya.verma@example.com",      phone: "+919811445566", role: "customer", password: "puja123" },
  { username: "sneha", name: "Sneha Iyer",          email: "sneha.iyer@example.com",       phone: "+919445667788", role: "customer", password: "puja123" },
  { username: "kavya", name: "Kavya Nair",          email: "kavya.nair@example.com",       phone: "+919847556600", role: "customer", password: "puja123" },
];

async function seedUsersIfEmpty(db: Client): Promise<void> {
  const count = await db.execute("SELECT COUNT(*) AS n FROM users");
  if (Number(count.rows[0].n) > 0) return;
  const now = new Date().toISOString();
  await db.batch(
    SEED_USERS.map((u) => ({
      sql: `INSERT INTO users (username, name, email, phone, role, password_hash, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [u.username, u.name, u.email, u.phone, u.role, hashPassword(u.password), now],
    })),
    "write"
  );
}

const SEED_PRIESTS: { name: string; phone: string; specialty: string }[] = [
  { name: "Raghav Shastri",  phone: "+919801234567", specialty: "Vedic rituals, Rudrabhishek" },
  { name: "Meera Bhat",      phone: "+919812345678", specialty: "Satyanarayan & Griha Pravesh" },
  { name: "Kedar Joglekar", phone: "+919823456789", specialty: "Navagraha Shanti, Jaap" },
  { name: "Savita Kulkarni", phone: "+919834567890", specialty: "Durga path, Chandi homa" },
];

async function seedPriestsIfEmpty(db: Client): Promise<void> {
  const count = await db.execute("SELECT COUNT(*) AS n FROM priests");
  if (Number(count.rows[0].n) > 0) return;
  const now = new Date().toISOString();
  await db.batch(
    SEED_PRIESTS.map((p) => ({
      sql: "INSERT INTO priests (name, phone, specialty, created_at) VALUES (?, ?, ?, ?)",
      args: [p.name, p.phone, p.specialty, now],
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
      // Migrations for databases created before these columns existed.
      for (const stmt of [
        "ALTER TABLE bookings ADD COLUMN video_url TEXT",
        "ALTER TABLE users ADD COLUMN email TEXT",
        "ALTER TABLE notifications ADD COLUMN template_params TEXT",
        "ALTER TABLE notifications ADD COLUMN wa_message_id TEXT",
        "ALTER TABLE notifications ADD COLUMN wa_status TEXT",
      ]) {
        try {
          await db.execute(stmt);
        } catch {
          // column already exists
        }
      }
      await seedIfEmpty(db);
      await seedUsersIfEmpty(db);
      // Backfill emails for demo accounts created before the email column.
      for (const u of SEED_USERS) {
        if (!u.email) continue;
        await db.execute({
          sql: "UPDATE users SET email = ? WHERE username = ? AND (email IS NULL OR email = '')",
          args: [u.email, u.username],
        });
      }
      // Backfill the devotional seed video on the completed seed booking.
      await db.execute({
        sql: "UPDATE bookings SET video_url = 'https://www.youtube.com/watch?v=JAlIgPcC7WQ' WHERE id = 'AS-2026-0004' AND (video_url IS NULL OR video_url = '/videos/sample-puja-video.mp4')",
        args: [],
      });
      await seedPriestsIfEmpty(db);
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
    email: row.email === null || row.email === undefined ? null : String(row.email),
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
    video_url: null,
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
export async function advanceBooking(
  id: string,
  actor: string = "admin",
  videoUrl?: string
): Promise<{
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

    // Reaching "Video Available" requires the puja's own recording: the
    // admin attaches the video link (or upload URL) with the advance.
    const effectiveVideo = videoUrl?.trim() || booking.video_url;
    if (next === "Video Available" && !effectiveVideo) {
      throw new WorkflowError(
        400,
        "Add the puja video (link or upload) before marking Video Available"
      );
    }

    const now = new Date().toISOString();
    const update = await tx.execute({
      sql: "UPDATE bookings SET status = ?, video_url = COALESCE(?, video_url), updated_at = ? WHERE id = ? AND status = ?",
      args: [next, videoUrl?.trim() || null, now, id, booking.status],
    });
    if (Number(update.rowsAffected) !== 1) {
      // Someone else moved it between our read and write; treat as a conflict.
      throw new WorkflowError(
        409,
        `Booking ${id} changed concurrently; refresh and retry`
      );
    }

    const updated: Booking = {
      ...booking,
      status: next,
      video_url: effectiveVideo ?? booking.video_url,
      updated_at: now,
    };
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

    await tx.execute({
      sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [id, "advance", actor, `${booking.status} -> ${next}`, now],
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

// ---------------------------------------------------------------- users

/** Look up a user by username, email or phone (one input, any kind). */
export async function getUserByIdentifier(
  identifier: string
): Promise<User | null> {
  const idf = identifier.trim().toLowerCase();
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM users WHERE username = ? OR lower(email) = ? OR phone = ?",
    args: [idf, idf, identifier.trim()],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    username: String(row.username),
    name: String(row.name),
    email: row.email === null || row.email === undefined ? null : String(row.email),
    phone: row.phone === null ? null : String(row.phone),
    role: row.role as User["role"],
    password_hash: String(row.password_hash),
    created_at: String(row.created_at),
  };
}

/**
 * Self-service devotee sign-up. Creates a customer account; bookings made
 * with the same phone number show up in their portal automatically.
 */
export async function createUserAccount(input: {
  name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<User> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim();
  if (!name) throw new WorkflowError(400, "Name is required");
  if (name.length > 120) throw new WorkflowError(400, "Name is too long");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new WorkflowError(400, "A valid email is required");
  if (!/^\+?\d{10,15}$/.test(phone.replace(/[\s-]/g, "")))
    throw new WorkflowError(400, "A valid phone number is required");
  if (input.password.length < 6)
    throw new WorkflowError(400, "Password must be at least 6 characters");

  // Username derived from the email's local part, made unique.
  const db = await getDb();
  const base = email.split("@")[0].replace(/[^a-z0-9._-]/g, "").slice(0, 24) || "devotee";
  let username = base;
  for (let i = 2; ; i++) {
    const clash = await db.execute({
      sql: "SELECT 1 FROM users WHERE username = ?",
      args: [username],
    });
    if (clash.rows.length === 0) break;
    username = `${base}${i}`;
    if (i > 50) throw new WorkflowError(409, "Could not allocate a username");
  }

  const dup = await db.execute({
    sql: "SELECT username FROM users WHERE lower(email) = ? OR phone = ?",
    args: [email, phone],
  });
  if (dup.rows.length > 0)
    throw new WorkflowError(
      409,
      "An account already exists for this email or phone - sign in instead"
    );

  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO users (username, name, email, phone, role, password_hash, created_at)
          VALUES (?, ?, ?, ?, 'customer', ?, ?)`,
    args: [username, name, email, phone, hashPassword(input.password), now],
  });
  return (await getUserByIdentifier(username))!;
}

/** The devotee account (if any) that owns a phone number, for email delivery. */
export async function getUserByPhone(phone: string): Promise<User | null> {
  return getUserByIdentifier(phone);
}

// ---------------------------------------------------------------- videos

/** Attach or replace the booking's own puja video (admin). */
export async function setBookingVideo(
  bookingId: string,
  videoUrl: string,
  actor: string
): Promise<Booking> {
  const url = videoUrl.trim();
  if (!/^https?:\/\//.test(url) && !url.startsWith("/videos/"))
    throw new WorkflowError(400, "Video must be an http(s) URL or an uploaded file");
  const db = await getDb();
  const booking = await getBooking(bookingId);
  if (!booking) throw new WorkflowError(404, `Booking ${bookingId} not found`);
  const now = new Date().toISOString();
  await db.batch([
    {
      sql: "UPDATE bookings SET video_url = ?, updated_at = ? WHERE id = ?",
      args: [url, now, bookingId],
    },
    {
      sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [bookingId, "video", actor, `Video attached: ${url.slice(0, 120)}`, now],
    },
  ]);
  return (await getBooking(bookingId))!;
}

// ---------------------------------------------------------------- OTP login

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Create a one-time login code for an existing account's email or phone.
 * Returns the code so the caller can deliver it (email/WhatsApp/mock).
 */
export async function createOtp(
  identifier: string
): Promise<{ user: User; code: string }> {
  const user = await getUserByIdentifier(identifier);
  if (!user)
    throw new WorkflowError(404, "No account found for that email or phone");
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const key = (user.email && identifier.includes("@") ? user.email : user.phone) ??
    identifier.trim();
  const now = new Date();
  await db0executeOtp(key, code, now);
  return { user, code };

  async function db0executeOtp(k: string, c: string, d: Date) {
    const db = await getDb();
    await db.execute({
      sql: `INSERT INTO otp_codes (identifier, code_hash, channel, expires_at, attempts, created_at)
            VALUES (?, ?, 'pending', ?, 0, ?)
            ON CONFLICT(identifier) DO UPDATE SET code_hash=excluded.code_hash, channel='pending', expires_at=excluded.expires_at, attempts=0, created_at=excluded.created_at`,
      args: [k, sha256(c), new Date(d.getTime() + 10 * 60_000).toISOString(), d.toISOString()],
    });
  }
}

/**
 * Fixed-window rate limiter backed by the database, so it holds across
 * serverless instances. Returns 0 when the call is allowed, otherwise the
 * seconds until the current window resets.
 */
export async function rateLimitRetryAfter(
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<number> {
  const db = await getDb();
  const now = Date.now();
  const existing = await db.execute({
    sql: "SELECT count, window_start FROM rate_limits WHERE bucket = ?",
    args: [bucket],
  });
  const row = existing.rows[0] as unknown as
    | { count: number; window_start: string }
    | undefined;
  if (!row || now - Date.parse(row.window_start) >= windowSeconds * 1000) {
    await db.execute({
      sql: `INSERT INTO rate_limits (bucket, count, window_start) VALUES (?, 1, ?)
            ON CONFLICT(bucket) DO UPDATE SET count=1, window_start=excluded.window_start`,
      args: [bucket, new Date(now).toISOString()],
    });
    return 0;
  }
  if (Number(row.count) >= limit) {
    return Math.max(
      1,
      Math.ceil((Date.parse(row.window_start) + windowSeconds * 1000 - now) / 1000)
    );
  }
  await db.execute({
    sql: "UPDATE rate_limits SET count = count + 1 WHERE bucket = ?",
    args: [bucket],
  });
  return 0;
}

/** Stamp how the OTP was (mock-)delivered, for the audit trail. */
export async function markOtpChannel(
  identifier: string,
  channel: string
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: "UPDATE otp_codes SET channel = ? WHERE identifier = ?",
    args: [channel, identifier],
  });
}

/**
 * Verify a one-time code. Returns the user on success; throws 401 on a wrong
 * code (max 5 attempts) and 410 on expiry. The row is deleted on success.
 */
export async function verifyOtp(
  identifier: string,
  code: string
): Promise<User> {
  const user = await getUserByIdentifier(identifier);
  if (!user)
    throw new WorkflowError(404, "No account found for that email or phone");
  const key = (user.email && identifier.includes("@") ? user.email : user.phone) ??
    identifier.trim();
  const db = await getDb();
  const row = (
    await db.execute({
      sql: "SELECT * FROM otp_codes WHERE identifier = ?",
      args: [key],
    })
  ).rows[0] as unknown as Record<string, unknown> | undefined;
  if (!row) throw new WorkflowError(401, "Request a new code first");
  if (String(row.expires_at) < new Date().toISOString())
    throw new WorkflowError(410, "That code expired - request a new one");
  if (Number(row.attempts) >= 5)
    throw new WorkflowError(429, "Too many tries - request a new code");
  if (String(row.code_hash) !== sha256(code.trim())) {
    await db.execute({
      sql: "UPDATE otp_codes SET attempts = attempts + 1 WHERE identifier = ?",
      args: [key],
    });
    throw new WorkflowError(401, "Wrong code");
  }
  await db.execute({
    sql: "DELETE FROM otp_codes WHERE identifier = ?",
    args: [key],
  });
  return user;
}

// ---------------------------------------------------------------- email log

export interface EmailLogEntry {
  id: number;
  booking_id: string | null;
  recipient: string;
  subject: string;
  message: string;
  channel: string;
  created_at: string;
}

/** Record an email (real or mock) in the log; returns the row id. */
export async function logEmail(input: {
  bookingId: string | null;
  recipient: string;
  subject: string;
  message: string;
  channel: string;
}): Promise<number> {
  const db = await getDb();
  const res = await db.execute({
    sql: `INSERT INTO email_log (booking_id, recipient, subject, message, channel, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [
      input.bookingId,
      input.recipient,
      input.subject,
      input.message,
      input.channel,
      new Date().toISOString(),
    ],
  });
  return Number(res.lastInsertRowid);
}

/** All logged emails, newest first (for the outbox). */
export async function listEmails(limit = 50): Promise<EmailLogEntry[]> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM email_log ORDER BY id DESC LIMIT ?",
    args: [limit],
  });
  return result.rows.map((r) => {
    const row = r as unknown as Record<string, unknown>;
    return {
      id: Number(row.id),
      booking_id: row.booking_id === null ? null : String(row.booking_id),
      recipient: String(row.recipient),
      subject: String(row.subject),
      message: String(row.message),
      channel: String(row.channel),
      created_at: String(row.created_at),
    };
  });
}

// ---------------------------------------------------------------- mappers

function toPriest(row: Record<string, unknown>): Priest {
  return {
    id: Number(row.id),
    name: String(row.name),
    phone: String(row.phone),
    specialty: String(row.specialty),
    created_at: String(row.created_at),
  };
}

function toAudit(row: Record<string, unknown>): AuditEntry {
  return {
    id: Number(row.id),
    booking_id: String(row.booking_id),
    action: String(row.action),
    actor: String(row.actor),
    details: String(row.details),
    created_at: String(row.created_at),
  };
}

function toPayment(row: Record<string, unknown>): Payment {
  return {
    id: String(row.id),
    booking_id: String(row.booking_id),
    amount: Number(row.amount),
    status: row.status as Payment["status"],
    method: row.method === null ? null : String(row.method),
    gateway: String(row.gateway),
    gateway_order_id:
      row.gateway_order_id === null ? null : String(row.gateway_order_id),
    gateway_payment_id:
      row.gateway_payment_id === null ? null : String(row.gateway_payment_id),
    created_at: String(row.created_at),
    paid_at: row.paid_at === null ? null : String(row.paid_at),
  };
}

function toRequest(row: Record<string, unknown>): ChangeRequest {
  return {
    id: Number(row.id),
    booking_id: String(row.booking_id),
    type: row.type as ChangeRequest["type"],
    new_date: row.new_date === null ? null : String(row.new_date),
    reason: row.reason === null ? null : String(row.reason),
    status: row.status as ChangeRequest["status"],
    created_at: String(row.created_at),
    resolved_at: row.resolved_at === null ? null : String(row.resolved_at),
    devotee_name:
      row.devotee_name === undefined || row.devotee_name === null
        ? undefined
        : String(row.devotee_name),
    puja_name:
      row.puja_name === undefined || row.puja_name === null
        ? undefined
        : String(row.puja_name),
    booking_date:
      row.booking_date === undefined || row.booking_date === null
        ? undefined
        : String(row.booking_date),
  };
}

// Small shared helper: record a notification row and deliver it after the
// surrounding write has committed. UNIQUE(booking_id, status) keeps every
// kind idempotent per booking.
async function recordNotification(
  db: Client,
  booking: Booking,
  kind: NotificationKind,
  extra?: Parameters<typeof renderNotification>[2],
  tx?: Awaited<ReturnType<Client["transaction"]>>
): Promise<Notification | null> {
  const now = new Date().toISOString();
  const message = renderNotification(booking, kind, extra);
  // The approved Meta template's parameters travel with the row, so the
  // delivery layer can send a template without re-deriving the booking.
  const params = JSON.stringify(templateParams(booking, kind, extra));
  const runner = tx ?? db;
  const insert = await runner.execute({
    sql: `INSERT OR IGNORE INTO notifications (booking_id, status, channel, recipient_phone, message, created_at, template_params)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [booking.id, kind, CHANNEL, booking.phone, message, now, params],
  });
  if (Number(insert.rowsAffected) !== 1) return null; // already recorded
  const row = await runner.execute({
    sql: "SELECT * FROM notifications WHERE id = ?",
    args: [Number(insert.lastInsertRowid)],
  });
  const notification = toNotification(
    row.rows[0] as unknown as Record<string, unknown>
  );
  if (tx) return notification; // caller delivers after commit
  return deliver(db, notification);
}

// ---------------------------------------------------------------- priests

export async function listPriests(): Promise<Priest[]> {
  const db = await getDb();
  const result = await db.execute("SELECT * FROM priests ORDER BY name ASC");
  return result.rows.map((r) => toPriest(r as unknown as Record<string, unknown>));
}

/** booking_id -> assigned priest name, for list/calendar views. */
export async function getAssignmentMap(): Promise<Record<string, string>> {
  const db = await getDb();
  const result = await db.execute(
    `SELECT a.booking_id AS booking_id, p.name AS priest_name
     FROM assignments a JOIN priests p ON p.id = a.priest_id`
  );
  const map: Record<string, string> = {};
  for (const r of result.rows) {
    map[String((r as unknown as Record<string, unknown>).booking_id)] = String(
      (r as unknown as Record<string, unknown>).priest_name
    );
  }
  return map;
}

export async function getAssignment(
  bookingId: string
): Promise<Assignment | null> {
  const db = await getDb();
  const result = await db.execute({
    sql: `SELECT a.booking_id AS booking_id, a.priest_id AS priest_id,
                 a.assigned_at AS assigned_at, p.name AS priest_name
          FROM assignments a JOIN priests p ON p.id = a.priest_id
          WHERE a.booking_id = ?`,
    args: [bookingId],
  });
  const row = result.rows[0] as unknown as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    booking_id: String(row.booking_id),
    priest_id: Number(row.priest_id),
    assigned_at: String(row.assigned_at),
    priest_name: String(row.priest_name),
  };
}

/** Assign (or re-assign) a priest: assignment + audit + devotee message. */
export async function assignPriest(
  bookingId: string,
  priestId: number,
  actor: string
): Promise<Assignment> {
  const db = await getDb();
  const booking = await getBooking(bookingId);
  if (!booking) throw new WorkflowError(404, `Booking ${bookingId} not found`);
  const priest = await db.execute({
    sql: "SELECT * FROM priests WHERE id = ?",
    args: [priestId],
  });
  if (priest.rows.length === 0)
    throw new WorkflowError(404, `Priest ${priestId} not found`);
  const priestName = String(
    (priest.rows[0] as unknown as Record<string, unknown>).name
  );

  const now = new Date().toISOString();
  const tx = await db.transaction("write");
  let pending: Notification | null = null;
  try {
    await tx.execute({
      sql: `INSERT INTO assignments (booking_id, priest_id, assigned_at)
            VALUES (?, ?, ?)
            ON CONFLICT (booking_id) DO UPDATE SET priest_id = excluded.priest_id, assigned_at = excluded.assigned_at`,
      args: [bookingId, priestId, now],
    });
    await tx.execute({
      sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [bookingId, "assign-priest", actor, `Assigned ${priestName}`, now],
    });
    pending = await recordNotification(
      db,
      booking,
      "Priest Assigned",
      { priest_name: priestName },
      tx
    );
    await tx.commit();
  } catch (err) {
    await tx.rollback();
    throw err;
  }
  if (pending) await deliver(db, pending);
  return {
    booking_id: bookingId,
    priest_id: priestId,
    assigned_at: now,
    priest_name: priestName,
  };
}

// ---------------------------------------------------------------- audit

export async function listAudit(limit = 100): Promise<AuditEntry[]> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM audit_log ORDER BY id DESC LIMIT ?",
    args: [limit],
  });
  return result.rows.map((r) => toAudit(r as unknown as Record<string, unknown>));
}

// ---------------------------------------------------------------- payments

export async function getPayment(bookingId: string): Promise<Payment | null> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM payments WHERE booking_id = ?",
    args: [bookingId],
  });
  const row = result.rows[0];
  return row ? toPayment(row as unknown as Record<string, unknown>) : null;
}

/** booking_id -> payment, for list views. */
/** The payment row that owns a gateway order id (webhook lookup). */
export async function findPaymentByOrderId(orderId: string): Promise<Payment | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT * FROM payments WHERE gateway_order_id = ?",
    args: [orderId],
  });
  const row = res.rows[0];
  return row ? toPayment(row as unknown as Record<string, unknown>) : null;
}

export async function getPaymentMap(): Promise<Record<string, Payment>> {
  const db = await getDb();
  const result = await db.execute("SELECT * FROM payments");
  const map: Record<string, Payment> = {};
  for (const r of result.rows) {
    const p = toPayment(r as unknown as Record<string, unknown>);
    map[p.booking_id] = p;
  }
  return map;
}

/**
 * Start a payment for a booking: store the row, then create the gateway
 * order (real Razorpay when keys are configured, simulator otherwise).
 * One payment per booking (UNIQUE); an existing "created" payment is reused.
 */
export async function startPayment(
  bookingId: string,
  createOrder: (b: Booking) => Promise<{
    gateway: string;
    orderId: string;
    keyId: string | null;
  }>
): Promise<{ payment: Payment; keyId: string | null; reused: boolean }> {
  const db = await getDb();
  const booking = await getBooking(bookingId);
  if (!booking) throw new WorkflowError(404, `Booking ${bookingId} not found`);
  if (booking.status === "Cancelled")
    throw new WorkflowError(409, `Booking ${bookingId} is cancelled`);

  const existing = await getPayment(bookingId);
  if (existing?.status === "paid")
    throw new WorkflowError(409, `Booking ${bookingId} is already paid`);
  if (existing?.status === "created") {
    return { payment: existing, keyId: process.env.RAZORPAY_KEY_ID ?? null, reused: true };
  }

  const order = await createOrder(booking);
  const now = new Date().toISOString();
  const id = `pay_${cryptoRandom()}`;
  await db.execute({
    sql: `INSERT INTO payments (id, booking_id, amount, status, method, gateway, gateway_order_id, created_at)
          VALUES (?, ?, ?, 'created', NULL, ?, ?, ?)`,
    args: [id, bookingId, booking.amount, order.gateway, order.orderId, now],
  });
  const payment = (await getPayment(bookingId))!;
  return { payment, keyId: order.keyId, reused: false };
}

function cryptoRandom(): string {
  // URL-safe id fragment (no crypto import needed in the browser bundle).
  return (
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 10)
  );
}

/** Mark a payment paid: row + audit + receipt notification to the devotee. */
export async function markPaymentPaid(
  bookingId: string,
  input: { method: string; gatewayPaymentId: string },
  actor: string
): Promise<Payment> {
  const db = await getDb();
  const booking = await getBooking(bookingId);
  if (!booking) throw new WorkflowError(404, `Booking ${bookingId} not found`);
  const payment = await getPayment(bookingId);
  if (!payment) throw new WorkflowError(404, "No payment started for this booking");
  if (payment.status === "paid") return payment;

  const now = new Date().toISOString();
  const tx = await db.transaction("write");
  let pending: Notification | null = null;
  try {
    const upd = await tx.execute({
      sql: `UPDATE payments SET status = 'paid', method = ?, gateway_payment_id = ?, paid_at = ?
            WHERE booking_id = ? AND status = 'created'`,
      args: [input.method, input.gatewayPaymentId, now, bookingId],
    });
    if (Number(upd.rowsAffected) !== 1)
      throw new WorkflowError(409, "Payment state changed; refresh and retry");
    await tx.execute({
      sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [
        bookingId,
        "payment",
        actor,
        `Paid Rs ${payment.amount.toLocaleString("en-IN")} via ${input.method} (${payment.gateway})`,
        now,
      ],
    });
    pending = await recordNotification(
      db,
      booking,
      "Payment Received",
      { amount: payment.amount },
      tx
    );
    await tx.commit();
  } catch (err) {
    await tx.rollback();
    throw err;
  }
  if (pending) await deliver(db, pending);
  return (await getPayment(bookingId))!;
}

// ---------------------------------------------------------------- ratings

export async function getRating(bookingId: string): Promise<Rating | null> {
  const db = await getDb();
  const result = await db.execute({
    sql: "SELECT * FROM ratings WHERE booking_id = ?",
    args: [bookingId],
  });
  const row = result.rows[0] as unknown as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    booking_id: String(row.booking_id),
    stars: Number(row.stars),
    comment: row.comment === null ? null : String(row.comment),
    created_at: String(row.created_at),
  };
}

export async function getRatingMap(): Promise<Record<string, Rating>> {
  const db = await getDb();
  const result = await db.execute("SELECT * FROM ratings");
  const map: Record<string, Rating> = {};
  for (const r of result.rows) {
    const row = r as unknown as Record<string, unknown>;
    map[String(row.booking_id)] = {
      booking_id: String(row.booking_id),
      stars: Number(row.stars),
      comment: row.comment === null ? null : String(row.comment),
      created_at: String(row.created_at),
    };
  }
  return map;
}

/** A devotee rates their completed puja (once the video is available). */
export async function rateBooking(
  bookingId: string,
  stars: number,
  comment: string | null,
  actor: string
): Promise<Rating> {
  const db = await getDb();
  const booking = await getBooking(bookingId);
  if (!booking) throw new WorkflowError(404, `Booking ${bookingId} not found`);
  if (booking.status !== "Video Available")
    throw new WorkflowError(
      409,
      "You can rate once the puja video is available"
    );
  if (!Number.isInteger(stars) || stars < 1 || stars > 5)
    throw new WorkflowError(400, "Stars must be 1-5");
  if (await getRating(bookingId))
    throw new WorkflowError(409, "This booking is already rated");

  const now = new Date().toISOString();
  await db.batch([
    {
      sql: "INSERT INTO ratings (booking_id, stars, comment, created_at) VALUES (?, ?, ?, ?)",
      args: [bookingId, stars, comment, now],
    },
    {
      sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [bookingId, "rating", actor, `Rated ${stars}/5`, now],
    },
  ]);
  return { booking_id: bookingId, stars, comment, created_at: now };
}

// ---------------------------------------------------------------- requests

export async function createChangeRequest(
  bookingId: string,
  type: ChangeRequest["type"],
  input: { new_date?: string | null; reason?: string | null },
  actor: string
): Promise<ChangeRequest> {
  const db = await getDb();
  const booking = await getBooking(bookingId);
  if (!booking) throw new WorkflowError(404, `Booking ${bookingId} not found`);
  if (booking.status === "Cancelled")
    throw new WorkflowError(409, `Booking ${bookingId} is already cancelled`);
  if (booking.status === "Video Available")
    throw new WorkflowError(409, "This puja is already complete");
  if (type === "reschedule") {
    if (!input.new_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.new_date))
      throw new WorkflowError(400, "A new date (yyyy-mm-dd) is required");
  }
  const dup = await db.execute({
    sql: "SELECT COUNT(*) AS n FROM requests WHERE booking_id = ? AND status = 'pending'",
    args: [bookingId],
  });
  if (Number(dup.rows[0].n) > 0)
    throw new WorkflowError(409, "A request is already pending for this booking");

  const now = new Date().toISOString();
  const insert = await db.execute({
    sql: `INSERT INTO requests (booking_id, type, new_date, reason, status, created_at)
          VALUES (?, ?, ?, ?, 'pending', ?)`,
    args: [bookingId, type, input.new_date ?? null, input.reason ?? null, now],
  });
  await db.execute({
    sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
    args: [
      bookingId,
      "request",
      actor,
      type === "reschedule"
        ? `Requested reschedule to ${input.new_date}`
        : "Requested cancellation",
      now,
    ],
  });
  const row = await db.execute({
    sql: "SELECT * FROM requests WHERE id = ?",
    args: [Number(insert.lastInsertRowid)],
  });
  return toRequest(row.rows[0] as unknown as Record<string, unknown>);
}

export async function listChangeRequests(
  status?: ChangeRequest["status"]
): Promise<ChangeRequest[]> {
  const db = await getDb();
  const where = status ? "WHERE r.status = ?" : "";
  const args = status ? [status] : [];
  const result = await db.execute({
    sql: `SELECT r.*, b.devotee_name AS devotee_name, b.puja_name AS puja_name,
                 b.booking_date AS booking_date
          FROM requests r JOIN bookings b ON b.id = r.booking_id
          ${where}
          ORDER BY r.id DESC LIMIT 100`,
    args,
  });
  return result.rows.map((r) => toRequest(r as unknown as Record<string, unknown>));
}

export async function getRequestsForBookings(
  bookingIds: string[]
): Promise<Record<string, ChangeRequest>> {
  const db = await getDb();
  const map: Record<string, ChangeRequest> = {};
  for (const id of bookingIds) {
    const result = await db.execute({
      sql: "SELECT * FROM requests WHERE booking_id = ? ORDER BY id DESC LIMIT 1",
      args: [id],
    });
    if (result.rows[0])
      map[id] = toRequest(result.rows[0] as unknown as Record<string, unknown>);
  }
  return map;
}

/**
 * Approve or reject a pending request. An approved reschedule moves the
 * puja date; an approved cancellation takes the booking out of the workflow.
 * Both notify the devotee and write the audit log, atomically.
 */
export async function decideChangeRequest(
  requestId: number,
  decision: "approved" | "rejected",
  actor: string
): Promise<ChangeRequest> {
  const db = await getDb();
  const tx = await db.transaction("write");
  const pending: Notification[] = [];
  try {
    const cur = await tx.execute({
      sql: "SELECT * FROM requests WHERE id = ?",
      args: [requestId],
    });
    if (cur.rows.length === 0)
      throw new WorkflowError(404, `Request ${requestId} not found`);
    const req = toRequest(cur.rows[0] as unknown as Record<string, unknown>);
    if (req.status !== "pending")
      throw new WorkflowError(409, `Request ${requestId} is already ${req.status}`);

    const brow = await tx.execute({
      sql: "SELECT * FROM bookings WHERE id = ?",
      args: [req.booking_id],
    });
    const booking = toBooking(brow.rows[0] as unknown as Record<string, unknown>);

    const now = new Date().toISOString();
    await tx.execute({
      sql: "UPDATE requests SET status = ?, resolved_at = ? WHERE id = ? AND status = 'pending'",
      args: [decision, now, requestId],
    });

    let details = `${decision === "approved" ? "Approved" : "Rejected"} ${req.type} request`;
    if (decision === "approved" && req.type === "reschedule" && req.new_date) {
      await tx.execute({
        sql: "UPDATE bookings SET booking_date = ?, updated_at = ? WHERE id = ?",
        args: [req.new_date, now, req.booking_id],
      });
      details = `Rescheduled to ${req.new_date}`;
      const n = await recordNotification(
        db,
        { ...booking, booking_date: req.new_date },
        "Booking Rescheduled",
        { new_date: req.new_date },
        tx
      );
      if (n) pending.push(n);
    }
    if (decision === "approved" && req.type === "cancel") {
      await tx.execute({
        sql: "UPDATE bookings SET status = 'Cancelled', updated_at = ? WHERE id = ?",
        args: [now, req.booking_id],
      });
      details = "Booking cancelled";
      const n = await recordNotification(db, booking, "Booking Cancelled", undefined, tx);
      if (n) pending.push(n);
    }
    await tx.execute({
      sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [req.booking_id, "request-decision", actor, details, now],
    });
    await tx.commit();
    return { ...req, status: decision, resolved_at: now };
  } catch (err) {
    await tx.rollback();
    throw err;
  } finally {
    if (pending.length > 0) {
      for (const n of pending) await deliver(db, n);
    }
  }
}

// ------------------------------------------------------- whatsapp threads

/** When this phone last messaged the WhatsApp Business number, if ever. */
export async function lastInboundAt(phone: string): Promise<string | null> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT last_inbound_at FROM whatsapp_threads WHERE phone = ?",
    args: [phone],
  });
  const row = res.rows[0];
  return row ? String(row.last_inbound_at) : null;
}

/** Record an inbound devotee message (opens Meta's 24-hour text window). */
export async function recordInboundMessage(
  phone: string,
  at: string = new Date().toISOString()
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO whatsapp_threads (phone, last_inbound_at) VALUES (?, ?)
          ON CONFLICT(phone) DO UPDATE SET last_inbound_at = excluded.last_inbound_at`,
    args: [phone, at],
  });
}

/** Stamp the outcome of a send onto the notification row. */
export async function updateNotificationDelivery(
  id: number,
  channel: string,
  messageId: string | null,
  status: string | null
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: "UPDATE notifications SET channel = ?, wa_message_id = COALESCE(?, wa_message_id), wa_status = ? WHERE id = ?",
    args: [channel, messageId, status, id],
  });
}

/** Update a notification by the wamid Meta returned (webhook path). */
export async function updateDeliveryByMessageId(
  messageId: string,
  status: string
): Promise<number> {
  const db = await getDb();
  const res = await db.execute({
    sql: "UPDATE notifications SET wa_status = ? WHERE wa_message_id = ?",
    args: [status, messageId],
  });
  return Number(res.rowsAffected);
}

/** Append an audit row for work done outside a workflow transaction. */
export async function appendAudit(
  bookingId: string,
  action: string,
  actor: string,
  details: string
): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: "INSERT INTO audit_log (booking_id, action, actor, details, created_at) VALUES (?, ?, ?, ?, ?)",
    args: [bookingId, action, actor, details, new Date().toISOString()],
  });
}

// ---------------------------------------------------------------- analytics

export interface Analytics {
  byStatus: Record<string, number>;
  revenueByDay: { date: string; amount: number }[];
  topPujas: { puja_name: string; count: number; revenue: number }[];
  payments: { collected: number; pending: number; collectedAmount: number };
  ratings: { average: number | null; count: number };
  upcomingWeek: number;
}

export async function getAnalytics(): Promise<Analytics> {
  const db = await getDb();

  const byStatusRows = await db.execute(
    "SELECT status, COUNT(*) AS n FROM bookings GROUP BY status"
  );
  const byStatus: Record<string, number> = {};
  for (const r of byStatusRows.rows)
    byStatus[String((r as unknown as Record<string, unknown>).status)] = Number(
      (r as unknown as Record<string, unknown>).n
    );

  const revRows = await db.execute(
    `SELECT booking_date AS d, SUM(amount) AS amt FROM bookings
     WHERE status != 'Cancelled' GROUP BY booking_date ORDER BY booking_date ASC`
  );
  const revenueByDay = revRows.rows.map((r) => ({
    date: String((r as unknown as Record<string, unknown>).d),
    amount: Number((r as unknown as Record<string, unknown>).amt),
  }));

  const topRows = await db.execute(
    `SELECT puja_name, COUNT(*) AS n, SUM(amount) AS amt FROM bookings
     WHERE status != 'Cancelled' GROUP BY puja_name ORDER BY amt DESC LIMIT 5`
  );
  const topPujas = topRows.rows.map((r) => ({
    puja_name: String((r as unknown as Record<string, unknown>).puja_name),
    count: Number((r as unknown as Record<string, unknown>).n),
    revenue: Number((r as unknown as Record<string, unknown>).amt),
  }));

  const payRows = await db.execute(
    `SELECT status, COUNT(*) AS n, COALESCE(SUM(amount),0) AS amt FROM payments GROUP BY status`
  );
  let collected = 0;
  let pending = 0;
  let collectedAmount = 0;
  for (const r of payRows.rows) {
    const row = r as unknown as Record<string, unknown>;
    if (String(row.status) === "paid") {
      collected = Number(row.n);
      collectedAmount = Number(row.amt);
    } else pending += Number(row.n);
  }

  const ratingRows = await db.execute(
    "SELECT AVG(stars) AS avg_stars, COUNT(*) AS n FROM ratings"
  );
  const avgRaw = (ratingRows.rows[0] as unknown as Record<string, unknown>)
    .avg_stars;
  const ratings = {
    average: avgRaw === null ? null : Math.round(Number(avgRaw) * 10) / 10,
    count: Number(
      (ratingRows.rows[0] as unknown as Record<string, unknown>).n
    ),
  };

  const week = await db.execute(
    `SELECT COUNT(*) AS n FROM bookings
     WHERE status != 'Cancelled' AND booking_date >= date('now') AND booking_date <= date('now', '+7 days')`
  );

  return {
    byStatus,
    revenueByDay,
    topPujas,
    payments: { collected, pending, collectedAmount },
    ratings,
    upcomingWeek: Number((week.rows[0] as unknown as Record<string, unknown>).n),
  };
}

// ---------------------------------------------------------------- reminders

/**
 * Send the 24-hour reminder for every active booking scheduled for tomorrow
 * (IST). Idempotent: UNIQUE(booking_id, status) means each booking gets the
 * "Reminder" message exactly once, however often this runs. Returns the
 * bookings reminded in this run.
 */
export async function runDueReminders(): Promise<Booking[]> {
  const db = await getDb();
  // "Tomorrow" in IST (UTC+5:30, no DST).
  const tomorrowIst = new Date(Date.now() + (24 * 60 + 330) * 60_000)
    .toISOString()
    .slice(0, 10);
  const due = await db.execute({
    sql: `SELECT * FROM bookings
          WHERE booking_date = ? AND status != 'Cancelled' AND status != 'Video Available'`,
    args: [tomorrowIst],
  });
  const reminded: Booking[] = [];
  for (const r of due.rows) {
    const booking = toBooking(r as unknown as Record<string, unknown>);
    const n = await recordNotification(db, booking, "Reminder");
    if (n) reminded.push(booking);
  }
  return reminded;
}

// ---------------------------------------------------------------- CSV

/** All bookings joined with payment status, for the admin CSV export. */
export async function listBookingsForExport(): Promise<
  (Booking & { payment_status: string; priest_name: string })[]
> {
  const db = await getDb();
  const result = await db.execute(
    `SELECT b.*,
            COALESCE(p.status, 'unpaid') AS payment_status,
            COALESCE(pr.name, '') AS priest_name
     FROM bookings b
     LEFT JOIN payments p ON p.booking_id = b.id
     LEFT JOIN assignments a ON a.booking_id = b.id
     LEFT JOIN priests pr ON pr.id = a.priest_id
     ORDER BY b.booking_date ASC, b.id ASC`
  );
  return result.rows.map((r) => {
    const row = r as unknown as Record<string, unknown>;
    return {
      ...toBooking(row),
      payment_status: String(row.payment_status),
      priest_name: String(row.priest_name),
    };
  });
}

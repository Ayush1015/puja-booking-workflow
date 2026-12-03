import { NextRequest, NextResponse } from "next/server";
import { createBooking, listBookings } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/bookings?q=<text>&status=<status>
export async function GET(req: NextRequest) {
  const denied = await adminGuard();
  if (denied) return denied;
  const q = req.nextUrl.searchParams.get("q") ?? undefined;
  const status = req.nextUrl.searchParams.get("status") ?? undefined;
  return NextResponse.json({ bookings: await listBookings({ q, status }) });
}

// POST /api/bookings  { devotee_name, phone, puja_name, booking_date, amount }
export async function POST(req: NextRequest) {
  const denied = await adminGuard();
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const devotee_name = String(body.devotee_name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const puja_name = String(body.puja_name ?? "").trim();
  const booking_date = String(body.booking_date ?? "").trim();
  const amount = Number(body.amount);

  if (!devotee_name || !phone || !puja_name) {
    return NextResponse.json(
      { error: "devotee_name, phone and puja_name are required" },
      { status: 400 }
    );
  }
  if (devotee_name.length > 120 || puja_name.length > 120) {
    return NextResponse.json(
      { error: "devotee_name and puja_name must be 120 characters or fewer" },
      { status: 400 }
    );
  }
  if (!/^\+?\d{10,15}$/.test(phone.replace(/[\s-]/g, ""))) {
    return NextResponse.json(
      { error: "A valid phone number is required (10-15 digits, optional +)" },
      { status: 400 }
    );
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(booking_date)) {
    return NextResponse.json(
      { error: "booking_date must be yyyy-mm-dd" },
      { status: 400 }
    );
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "amount must be a positive number (INR)" },
      { status: 400 }
    );
  }

  const booking = await createBooking({
    devotee_name,
    phone,
    puja_name,
    booking_date,
    amount: Math.round(amount),
  });
  return NextResponse.json({ booking }, { status: 201 });
}

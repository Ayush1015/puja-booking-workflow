import { listBookingsForExport } from "@/lib/db";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// GET /api/bookings.csv -> every booking with priest + payment status, as a
// spreadsheet-ready CSV download.
export async function GET() {
  const denied = await adminGuard();
  if (denied) return denied;
  const rows = await listBookingsForExport();
  const header = [
    "Booking ID",
    "Devotee",
    "Phone",
    "Puja",
    "Date",
    "Amount (INR)",
    "Status",
    "Priest",
    "Payment",
    "Created",
  ];
  const lines = [header.join(",")];
  for (const b of rows) {
    lines.push(
      [
        b.id,
        b.devotee_name,
        b.phone,
        b.puja_name,
        b.booking_date,
        b.amount,
        b.status,
        b.priest_name,
        b.payment_status,
        b.created_at,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return new Response(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="aaradhya-setu-bookings.csv"',
    },
  });
}

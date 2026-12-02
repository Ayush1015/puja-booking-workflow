import type { BookingStatus } from "@/lib/types";

const CLASS: Record<BookingStatus, string> = {
  "Booking Confirmed": "badge badge-confirmed",
  "Puja Started": "badge badge-started",
  "Puja Completed": "badge badge-completed",
  "Video Available": "badge badge-video",
};

/** Colored pill showing a booking's workflow state. */
export function StatusBadge({ status }: { status: BookingStatus }) {
  return <span className={CLASS[status]}>{status}</span>;
}

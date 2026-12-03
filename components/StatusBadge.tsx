import type { AnyStatus } from "@/lib/types";

const CLASS: Record<AnyStatus, string> = {
  "Booking Confirmed": "badge badge-confirmed",
  "Puja Started": "badge badge-started",
  "Puja Completed": "badge badge-completed",
  "Video Available": "badge badge-video",
  Cancelled: "badge badge-cancel",
};

/** Colored pill showing a booking's workflow state. */
export function StatusBadge({ status }: { status: AnyStatus }) {
  return <span className={CLASS[status]}>{status}</span>;
}

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { listChangeRequests } from "@/lib/db";
import { RequestList } from "@/components/RequestList";

export const dynamic = "force-dynamic";

/** Admin queue of devotee reschedule/cancellation requests. */
export default async function RequestsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/requests");
  if (user.role !== "admin") redirect("/my");

  const requests = await listChangeRequests();
  return (
    <>
      <div className="page-head">
        <h1>Change requests</h1>
        <p className="muted">
          Devotees ask to reschedule or cancel; approving applies the change
          and WhatsApps them the outcome.
        </p>
      </div>
      <RequestList initial={requests} />
    </>
  );
}

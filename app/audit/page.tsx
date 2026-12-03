import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { listAudit } from "@/lib/db";
import { fmtTs } from "@/lib/format";

export const dynamic = "force-dynamic";

/** Audit log: every status change, assignment, payment and request. */
export default async function AuditPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/audit");
  if (user.role !== "admin") redirect("/my");

  const entries = await listAudit(200);

  return (
    <>
      <div className="page-head">
        <h1>Audit log</h1>
        <p className="muted">
          Who changed what, when - status advances, priest assignments,
          payments and request decisions.
        </p>
      </div>
      {entries.length === 0 ? (
        <p className="muted">Nothing recorded yet.</p>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Booking</th>
                <th>Action</th>
                <th>Actor</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="muted">{fmtTs(e.created_at)}</td>
                  <td className="mono">{e.booking_id}</td>
                  <td>
                    <span className="badge badge-plain">{e.action}</span>
                  </td>
                  <td>{e.actor}</td>
                  <td>{e.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

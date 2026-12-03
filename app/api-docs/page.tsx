import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { API_ENDPOINTS } from "@/lib/api-docs";

export const dynamic = "force-dynamic";

/**
 * REST API documentation: every endpoint, its auth rule and a sample body.
 * A Postman collection with the same routes can be downloaded from
 * /postman-collection.json.
 */
export default async function ApiDocsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/api-docs");

  return (
    <>
      <div className="page-head">
        <h1>API documentation</h1>
        <p className="muted">
          The whole product runs on this REST API (Next.js route handlers
          under <code>app/api</code>). Auth is an HTTP-only session cookie;
          "admin" endpoints also check the role.{" "}
          <a href="/postman-collection.json" download>
            Download the Postman collection
          </a>
          .
        </p>
      </div>

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>Method</th>
              <th>Endpoint</th>
              <th>Auth</th>
              <th>What it does</th>
            </tr>
          </thead>
          <tbody>
            {API_ENDPOINTS.map((e) => (
              <tr key={`${e.method} ${e.path}`}>
                <td>
                  <span className="badge badge-plain">{e.method}</span>
                </td>
                <td className="mono">{e.path}</td>
                <td className="muted">{e.auth}</td>
                <td>
                  {e.summary}
                  {e.body && (
                    <pre className="api-body">
                      <code>{e.body}</code>
                    </pre>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

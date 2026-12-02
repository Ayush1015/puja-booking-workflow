import type { ReactNode } from "react";

/** Transient feedback message, auto-dismissed by the parent after a timeout. */
export function Toast({
  kind,
  children,
}: {
  kind: "ok" | "err";
  children: ReactNode;
}) {
  return (
    <div
      className={`toast ${kind === "ok" ? "toast-ok" : "toast-err"}`}
      role="status"
    >
      {children}
    </div>
  );
}

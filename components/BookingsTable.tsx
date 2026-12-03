"use client";

import { useState } from "react";
import Link from "next/link";
import type { Booking } from "@/lib/types";
import { nextStatus } from "@/lib/workflow";
import { fmtDate, inr } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

type SortKey = "devotee_name" | "booking_date" | "amount";

/**
 * The bookings table. Sorting is client-side over the list the API returned
 * (the API already applied search + status filters).
 */
export function BookingsTable({
  bookings,
  busyId,
  onOpen,
  onAdvance,
}: {
  bookings: Booking[] | null; // null = still loading
  busyId: string | null;
  onOpen: (id: string) => void;
  onAdvance: (id: string) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("booking_date");
  const [sortAsc, setSortAsc] = useState(true);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  const sorted = bookings
    ? [...bookings].sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        const cmp =
          typeof av === "number" && typeof bv === "number"
            ? av - bv
            : String(av).localeCompare(String(bv));
        return sortAsc ? cmp : -cmp;
      })
    : null;

  const arrow = (key: SortKey) =>
    sortKey === key ? (sortAsc ? " ↑" : " ↓") : "";

  return (
    <div className="card table-wrap">
      <table>
        <thead>
          <tr>
            <th>Booking ID</th>
            <th className="sortable" onClick={() => toggleSort("devotee_name")}>
              Devotee{arrow("devotee_name")}
            </th>
            <th>Puja</th>
            <th className="sortable" onClick={() => toggleSort("booking_date")}>
              Date{arrow("booking_date")}
            </th>
            <th className="num sortable" onClick={() => toggleSort("amount")}>
              Amount{arrow("amount")}
            </th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {sorted === null &&
            Array.from({ length: 5 }).map((_, i) => (
              <tr key={i} className="skeleton-row">
                <td colSpan={7}>
                  <span className="skeleton skeleton-line" />
                </td>
              </tr>
            ))}
          {sorted !== null &&
            sorted.map((b, i) => {
              const next = nextStatus(b.status);
              return (
                <tr
                  key={b.id}
                  className="row-enter"
                  style={{ "--i": i } as React.CSSProperties}
                  onClick={() => onOpen(b.id)}
                >
                  <td className="mono">{b.id}</td>
                  <td className="wrap">{b.devotee_name}</td>
                  <td className="wrap">{b.puja_name}</td>
                  <td>{fmtDate(b.booking_date)}</td>
                  <td className="num">{inr(b.amount)}</td>
                  <td>
                    <StatusBadge status={b.status} />
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {next ? (
                      <button
                        className="btn"
                        disabled={busyId === b.id}
                        onClick={() => onAdvance(b.id)}
                      >
                        {busyId === b.id ? "Updating..." : `Mark ${next}`}
                      </button>
                    ) : (
                      <div className="done-cell">
                        <span className="done">Workflow complete</span>
                        <Link className="watch-link" href={`/video/${b.id}`}>
                          Watch video
                        </Link>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          {sorted !== null && sorted.length === 0 && (
            <tr>
              <td colSpan={7} className="muted center">
                No bookings match. Try a different search or filter.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

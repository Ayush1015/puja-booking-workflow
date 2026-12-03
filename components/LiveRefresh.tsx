"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Live status for the devotee portal: re-fetches the page's server data
 * every 15 seconds so a status change (or a new WhatsApp message) shows up
 * without a manual refresh. The green dot shows the feed is live.
 */
export function LiveRefresh({ intervalMs = 15000 }: { intervalMs?: number }) {
  const router = useRouter();
  const [lastTick, setLastTick] = useState<Date | null>(null);

  useEffect(() => {
    const t = setInterval(() => {
      router.refresh();
      setLastTick(new Date());
    }, intervalMs);
    return () => clearInterval(t);
  }, [router, intervalMs]);

  return (
    <span className="live-pill" title="This page refreshes itself every 15 seconds">
      <span className="live-dot" />
      Live
      {lastTick && (
        <span className="muted">
          {" "}
          · updated{" "}
          {lastTick.toLocaleTimeString("en-IN", {
            hour: "numeric",
            minute: "2-digit",
          })}
        </span>
      )}
    </span>
  );
}

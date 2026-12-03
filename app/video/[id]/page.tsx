import Link from "next/link";
import { redirect } from "next/navigation";
import { getBooking } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { fmtDate, inr } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";

// Always read the booking live: the video appears the moment the workflow
// reaches "Video Available", so this page must never be cached statically.
export const dynamic = "force-dynamic";

/**
 * Devotee-facing puja video page. This is the link the "Video Available"
 * WhatsApp message points to. The recording itself is a self-hosted sample
 * file (public/videos) - in production each booking's real puja recording
 * would be uploaded and streamed here, with no change to the workflow.
 */
export default async function VideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The WhatsApp link is private to the devotee: sign in first, and a
  // customer can only open a video for a booking on their own number.
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=/video/${encodeURIComponent(id)}`);

  const booking = await getBooking(id);
  const wrongDevotee =
    user.role === "customer" && booking && booking.phone !== user.phone;

  return (
    <main className="video-page">
      <div className="video-shell">
        <Link href={user.role === "admin" ? "/" : "/my"} className="video-back">
          &larr; {user.role === "admin" ? "Admin dashboard" : "My Pujas"}
        </Link>

        {!booking ? (
          <div className="video-card">
            <h1>Booking not found</h1>
            <p className="muted">
              No booking with ID <span className="mono">{id}</span> exists.
              Check the link from your WhatsApp message.
            </p>
          </div>
        ) : wrongDevotee ? (
          <div className="video-card">
            <h1>This video belongs to another devotee</h1>
            <p className="muted">
              You are signed in as {user.name}. This video is private to the
              devotee who booked it. Open your own bookings from{" "}
              <Link href="/my">My Pujas</Link>.
            </p>
          </div>
        ) : booking.status !== "Video Available" ? (
          <div className="video-card">
            <h1>{booking.puja_name}</h1>
            <p className="muted">
              Booking <span className="mono">{booking.id}</span> for{" "}
              {booking.devotee_name} &middot; {fmtDate(booking.booking_date)}
            </p>
            <p>
              The video is not ready yet &mdash; the puja is currently at:{" "}
              <StatusBadge status={booking.status} />
            </p>
            <p className="muted">
              We will WhatsApp you the moment your video is available.
            </p>
          </div>
        ) : (
          <div className="video-card">
            <div className="video-head">
              <div>
                <h1>{booking.puja_name}</h1>
                <p className="muted">
                  Booking <span className="mono">{booking.id}</span> &middot;{" "}
                  {booking.devotee_name} &middot;{" "}
                  {fmtDate(booking.booking_date)} &middot;{" "}
                  {inr(booking.amount)}
                </p>
              </div>
              <StatusBadge status={booking.status} />
            </div>

            <video
              className="video-frame"
              controls
              playsInline
              preload="metadata"
              poster="/videos/sample-puja-video-poster.jpg"
              src="/videos/sample-puja-video.mp4"
            />
            <p className="muted video-note">
              Sample recording for this demo &mdash; in production the
              devotee&rsquo;s actual puja video plays here.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

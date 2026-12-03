// Per-booking puja videos. The admin attaches a video when the booking
// reaches "Video Available": either a link (YouTube, Google Drive, or any
// direct .mp4 URL) or a file uploaded to Vercel Blob. This module classifies
// the stored URL so the video page knows how to render it.

export type VideoSource =
  | { kind: "youtube"; embedUrl: string }
  | { kind: "drive"; embedUrl: string }
  | { kind: "file"; src: string };

function youtubeId(url: URL): string | null {
  if (url.hostname === "youtu.be") return url.pathname.slice(1) || null;
  if (url.hostname.endsWith("youtube.com")) {
    if (url.pathname === "/watch") return url.searchParams.get("v");
    const m = url.pathname.match(/^\/(embed|shorts)\/([^/?]+)/);
    if (m) return m[2];
  }
  return null;
}

function driveId(url: URL): string | null {
  if (!url.hostname.endsWith("drive.google.com")) return null;
  const m = url.pathname.match(/\/file\/d\/([^/]+)/);
  return m ? m[1] : null;
}

/** Classify a stored video URL for rendering. Defaults to a direct file. */
export function classifyVideo(url: string): VideoSource {
  try {
    const u = new URL(url, "https://local.invalid");
    const yt = youtubeId(u);
    if (yt) return { kind: "youtube", embedUrl: `https://www.youtube.com/embed/${yt}` };
    const dr = driveId(u);
    if (dr) return { kind: "drive", embedUrl: `https://drive.google.com/file/d/${dr}/preview` };
  } catch {
    // not a parseable URL: fall through to file
  }
  return { kind: "file", src: url };
}

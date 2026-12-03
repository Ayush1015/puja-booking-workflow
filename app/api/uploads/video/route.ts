import { NextRequest, NextResponse } from "next/server";
import { adminGuard } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/uploads/video  (multipart form: file, bookingId)
// Uploads a puja recording to Vercel Blob and returns its public URL.
// Free tier: 1 GB storage on Vercel Hobby. Without BLOB_READ_WRITE_TOKEN the
// admin pastes a video link instead - the rest of the flow is identical.
export async function POST(req: NextRequest) {
  const denied = await adminGuard();
  if (denied) return denied;

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      {
        error:
          "Uploads need Vercel Blob (free tier). Add BLOB_READ_WRITE_TOKEN, or paste a video link instead.",
      },
      { status: 501 }
    );
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const bookingId = String(form?.get("bookingId") ?? "booking");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  if (file.size > 200 * 1024 * 1024) {
    return NextResponse.json({ error: "Max 200 MB per video" }, { status: 413 });
  }

  const { put } = await import("@vercel/blob");
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const blob = await put(`puja-videos/${bookingId}-${Date.now()}-${safeName}`, file, {
    access: "public",
    contentType: file.type || "video/mp4",
  });
  return NextResponse.json({ url: blob.url }, { status: 201 });
}

import { NextRequest, NextResponse } from "next/server";
import { createOtp, markOtpChannel, rateLimitRetryAfter, WorkflowError } from "@/lib/db";
import { sendEmail } from "@/lib/notify-email";
import { whatsappConfigured } from "@/lib/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/auth/otp/request  { identifier: email or phone }
// Generates a 6-digit login code (valid 10 minutes) and delivers it: real
// email via Resend or Brevo / real WhatsApp via Meta when configured, otherwise mock
// mode returns the code so the flow still demos end to end.
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const identifier = String(body.identifier ?? "").trim();
  if (!identifier)
    return NextResponse.json({ error: "Email or phone is required" }, { status: 400 });

  // 5 code requests per identifier per 10 minutes.
  const retryAfter = await rateLimitRetryAfter(
    `otp:${identifier.toLowerCase()}`,
    5,
    600
  );
  if (retryAfter > 0)
    return NextResponse.json(
      { error: `Too many code requests. Please try again in ${Math.ceil(retryAfter / 60)} minute(s).` },
      { status: 429 }
    );

  try {
    const { user, code } = await createOtp(identifier);
    const text = `Namaste ${user.name}! Your Aaradhya Setu login code is ${code}. It expires in 10 minutes.`;

    if (identifier.includes("@") && user.email) {
      const { channel } = await sendEmail({
        to: user.email,
        subject: `${code} is your Aaradhya Setu login code`,
        text,
      });
      await markOtpChannel(user.email, channel);
      if (channel !== "email") {
        // mock mode: hand the code back so the demo can proceed
        return NextResponse.json({ delivery: channel, mockCode: code });
      }
      return NextResponse.json({ delivery: "email" });
    }

    const phone = user.phone ?? identifier;
    if (whatsappConfigured()) {
      const { deliverOtpWhatsApp } = await import("@/lib/notify");
      const ok = await deliverOtpWhatsApp(phone, text);
      await markOtpChannel(phone, ok ? "whatsapp" : "whatsapp-failed");
      if (ok) return NextResponse.json({ delivery: "whatsapp" });
      return NextResponse.json({ delivery: "whatsapp-failed", mockCode: code });
    }
    await markOtpChannel(phone, "whatsapp-mock");
    return NextResponse.json({ delivery: "whatsapp-mock", mockCode: code });
  } catch (err) {
    if (err instanceof WorkflowError)
      return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

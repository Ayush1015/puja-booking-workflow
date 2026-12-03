import { test } from "node:test";
import assert from "node:assert/strict";

// Throwaway in-memory database, same pattern as the other suites.
process.env.AARADHYA_DB_URL = ":memory:";
delete process.env.BREVO_API_KEY; // force the email mock channel

const db = await import("../lib/db.ts");
const {
  createUserAccount,
  getUserByIdentifier,
  createOtp,
  verifyOtp,
  setBookingVideo,
  advanceBooking,
  getBooking,
  listEmails,
  WorkflowError,
} = db;
const { classifyVideo } = await import("../lib/video.ts");
const { sendEmail } = await import("../lib/notify-email.ts");
const { verifyPassword } = await import("../lib/password.ts");

test("classifyVideo: youtube links become embeds", () => {
  const v = classifyVideo("https://www.youtube.com/watch?v=abc123XYZ_-");
  assert.equal(v.kind, "youtube");
  assert.equal(v.embedUrl, "https://www.youtube.com/embed/abc123XYZ_-");
  const short = classifyVideo("https://youtu.be/abc123XYZ_-");
  assert.equal(short.kind, "youtube");
  assert.equal(short.embedUrl, "https://www.youtube.com/embed/abc123XYZ_-");
});

test("classifyVideo: drive links become preview embeds, everything else is a file", () => {
  const d = classifyVideo("https://drive.google.com/file/d/1AbC_dEf/view?usp=sharing");
  assert.equal(d.kind, "drive");
  assert.equal(d.embedUrl, "https://drive.google.com/file/d/1AbC_dEf/preview");
  const f = classifyVideo("/videos/sample-puja-video.mp4");
  assert.equal(f.kind, "file");
  assert.equal(f.src, "/videos/sample-puja-video.mp4");
  const blob = classifyVideo("https://xyz.public.blob.vercel-storage.com/puja.mp4");
  assert.equal(blob.kind, "file");
});

test("signup creates a real account with a scrypt-hashed password", async () => {
  const user = await createUserAccount({
    name: "Meera Nair",
    email: "meera.nair@example.com",
    phone: "+919900112233",
    password: "secret123",
  });
  assert.equal(user.role, "customer");
  assert.equal(user.email, "meera.nair@example.com");
  assert.ok(user.username.length > 0);
  assert.notEqual(user.password_hash, "secret123");
  assert.ok(verifyPassword("secret123", user.password_hash));
  assert.ok(!verifyPassword("wrong", user.password_hash));
});

test("signup rejects duplicate email or phone", async () => {
  await assert.rejects(
    createUserAccount({
      name: "Meera Again",
      email: "MEERA.NAIR@example.com",
      phone: "+919900119999",
      password: "secret123",
    }),
    (e: unknown) => e instanceof WorkflowError && (e as { status: number }).status === 409
  );
  await assert.rejects(
    createUserAccount({
      name: "Meera Again",
      email: "meera.other@example.com",
      phone: "+919900112233",
      password: "secret123",
    }),
    (e: unknown) => e instanceof WorkflowError && (e as { status: number }).status === 409
  );
});

test("identifier login resolves username, email and phone", async () => {
  const byEmail = await getUserByIdentifier("meera.nair@example.com");
  const byPhone = await getUserByIdentifier("+919900112233");
  assert.equal(byEmail?.id, byPhone?.id);
  const seedByName = await getUserByIdentifier("sneha");
  const seedByPhone = await getUserByIdentifier("+919445667788");
  assert.equal(seedByName?.id, seedByPhone?.id);
});

test("OTP flow: request then verify signs the devotee in", async () => {
  const { code } = await createOtp("meera.nair@example.com");
  assert.match(code, /^\d{6}$/);
  const user = await verifyOtp("meera.nair@example.com", code);
  assert.equal(user.email, "meera.nair@example.com");
  // a code is single-use
  await assert.rejects(verifyOtp("meera.nair@example.com", code));
  await assert.rejects(createOtp("nobody@example.com"));
});

test("advancing to 'Video Available' requires a video and stores it per booking", async () => {
  // Walk AS-2026-0001 to 'Puja Completed'; the last step needs a video.
  await advanceBooking("AS-2026-0001", "admin");
  await advanceBooking("AS-2026-0001", "admin");
  assert.equal((await getBooking("AS-2026-0001"))?.status, "Puja Completed");
  await assert.rejects(
    advanceBooking("AS-2026-0001", "admin"),
    (e: unknown) => e instanceof WorkflowError && /video/i.test((e as Error).message)
  );
  const { booking } = await advanceBooking(
    "AS-2026-0001",
    "admin",
    "https://www.youtube.com/watch?v=abc123XYZ_-"
  );
  assert.equal(booking.status, "Video Available");
  assert.equal(booking.video_url, "https://www.youtube.com/watch?v=abc123XYZ_-");
  // other bookings keep their own video
  const other = await getBooking("AS-2026-0004");
  assert.equal(other?.video_url, "https://www.youtube.com/watch?v=JAlIgPcC7WQ");
});

test("setBookingVideo validates and replaces a booking's video", async () => {
  const updated = await setBookingVideo(
    "AS-2026-0001",
    "https://drive.google.com/file/d/1AbC_dEf/view",
    "admin"
  );
  assert.equal(updated.video_url, "https://drive.google.com/file/d/1AbC_dEf/view");
  await assert.rejects(setBookingVideo("AS-2026-0001", "not-a-url", "admin"));
});

test("email falls back to the logged mock channel without a provider key", async () => {
  const result = await sendEmail({
    bookingId: "AS-2026-0001",
    to: "rohan@example.com",
    subject: "Puja update",
    text: "Your puja video is ready.",
  });
  assert.equal(result.channel, "email-mock");
  const logged = await listEmails(10);
  assert.ok(logged.some((m) => m.recipient === "rohan@example.com" && m.channel === "email-mock"));
});

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { generateOtpCode, hashOtpCode, OTP_TTL_MINUTES } from "@/lib/auth";
import { sendOtpEmail } from "@/lib/mailer";

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid email required" }, { status: 400 });
  }
  const { email } = parsed.data;

  const user = await db.user.upsert({
    where: { email },
    update: {},
    create: { email },
  });

  const code = generateOtpCode();
  const codeHash = await hashOtpCode(code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000);

  // Invalidate any prior unconsumed codes, then issue a fresh one.
  await db.otpCode.updateMany({
    where: { userId: user.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  await db.otpCode.create({
    data: { userId: user.id, codeHash, expiresAt },
  });

  try {
    await sendOtpEmail(email, code);
  } catch (err) {
    console.error("Failed to send OTP email", err);
    return NextResponse.json({ error: "Could not send email. Check SMTP configuration." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}

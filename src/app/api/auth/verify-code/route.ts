import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { signSession, setSessionCookie, verifyOtpCode, MAX_VERIFY_ATTEMPTS } from "@/lib/auth";

const schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code: z.string().trim().length(6),
});

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Email and 6-digit code required" }, { status: 400 });
  }
  const { email, code } = parsed.data;

  const user = await db.user.findUnique({ where: { email } });
  if (!user) {
    return NextResponse.json({ error: "Invalid code" }, { status: 400 });
  }

  const otp = await db.otpCode.findFirst({
    where: { userId: user.id, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });

  if (!otp || otp.attempts >= MAX_VERIFY_ATTEMPTS) {
    return NextResponse.json({ error: "Invalid or expired code" }, { status: 400 });
  }

  const valid = await verifyOtpCode(code, otp.codeHash);
  if (!valid) {
    await db.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    return NextResponse.json({ error: "Invalid or expired code" }, { status: 400 });
  }

  await db.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });

  const token = await signSession({ userId: user.id, email: user.email });
  await setSessionCookie(token);

  return NextResponse.json({ ok: true });
}

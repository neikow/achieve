import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";

const cookieStore = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (cookieStore.has(name) ? { name, value: cookieStore.get(name)! } : undefined),
    set: (name: string, value: string) => {
      cookieStore.set(name, value);
    },
    delete: (name: string) => {
      cookieStore.delete(name);
    },
  })),
}));

const sendOtpEmail = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/mailer", () => ({ sendOtpEmail: (...args: [string, string]) => sendOtpEmail(...args) }));

import { POST as requestCode } from "@/app/api/auth/request-code/route";
import { POST as verifyCode } from "@/app/api/auth/verify-code/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { SESSION_COOKIE_NAME } from "@/lib/auth";

function jsonReq(url: string, body: unknown) {
  return new NextRequest(new URL(url, "http://localhost"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  } as never);
}

beforeEach(() => {
  cookieStore.clear();
  sendOtpEmail.mockClear();
  sendOtpEmail.mockResolvedValue(undefined);
});

describe("POST /api/auth/request-code", () => {
  it("rejects an invalid email", async () => {
    const res = await requestCode(jsonReq("/api/auth/request-code", { email: "nope" }));
    expect(res.status).toBe(400);
    expect(sendOtpEmail).not.toHaveBeenCalled();
  });

  it("creates a user, issues an otp, and emails the code", async () => {
    const email = `req-${Date.now()}@test.dev`;
    const res = await requestCode(jsonReq("/api/auth/request-code", { email }));
    expect(res.status).toBe(200);
    expect(sendOtpEmail).toHaveBeenCalledTimes(1);
    expect(sendOtpEmail.mock.calls[0][0]).toBe(email);

    const user = await db.user.findUnique({ where: { email } });
    expect(user).not.toBeNull();
    const otps = await db.otpCode.findMany({ where: { userId: user!.id } });
    expect(otps).toHaveLength(1);
  });

  it("invalidates a prior unconsumed code when a new one is requested", async () => {
    const email = `req2-${Date.now()}@test.dev`;
    await requestCode(jsonReq("/api/auth/request-code", { email }));
    await requestCode(jsonReq("/api/auth/request-code", { email }));

    const user = await db.user.findUnique({ where: { email } });
    const otps = await db.otpCode.findMany({ where: { userId: user!.id } });
    expect(otps).toHaveLength(2);
    expect(otps.filter((o) => o.consumedAt === null)).toHaveLength(1);
  });

  it("returns 502 when the mailer fails", async () => {
    sendOtpEmail.mockRejectedValueOnce(new Error("smtp down"));
    const res = await requestCode(jsonReq("/api/auth/request-code", { email: `fail-${Date.now()}@test.dev` }));
    expect(res.status).toBe(502);
  });
});

describe("POST /api/auth/verify-code", () => {
  it("rejects a malformed payload", async () => {
    const res = await verifyCode(jsonReq("/api/auth/verify-code", { email: "nope", code: "1" }));
    expect(res.status).toBe(400);
  });

  it("rejects a code for an email with no account", async () => {
    const res = await verifyCode(
      jsonReq("/api/auth/verify-code", { email: `ghost-${Date.now()}@test.dev`, code: "123456" })
    );
    expect(res.status).toBe(400);
  });

  it("verifies the correct code and sets a session cookie", async () => {
    const email = `verify-${Date.now()}@test.dev`;
    await requestCode(jsonReq("/api/auth/request-code", { email }));
    const sentCode = sendOtpEmail.mock.calls[0][1] as string;

    const res = await verifyCode(jsonReq("/api/auth/verify-code", { email, code: sentCode }));
    expect(res.status).toBe(200);
    expect(cookieStore.has(SESSION_COOKIE_NAME)).toBe(true);

    const user = await db.user.findUnique({ where: { email } });
    const otp = await db.otpCode.findFirst({ where: { userId: user!.id } });
    expect(otp!.consumedAt).not.toBeNull();
  });

  it("rejects an incorrect code and records the attempt", async () => {
    const email = `wrongcode-${Date.now()}@test.dev`;
    await requestCode(jsonReq("/api/auth/request-code", { email }));

    const res = await verifyCode(jsonReq("/api/auth/verify-code", { email, code: "000000" }));
    expect(res.status).toBe(400);

    const user = await db.user.findUnique({ where: { email } });
    const otp = await db.otpCode.findFirst({ where: { userId: user!.id } });
    expect(otp!.attempts).toBeGreaterThanOrEqual(1);
  });

  it("locks out after too many failed attempts even with a fresh guess", async () => {
    const email = `lockout-${Date.now()}@test.dev`;
    await requestCode(jsonReq("/api/auth/request-code", { email }));
    const sentCode = sendOtpEmail.mock.calls[0][1] as string;

    for (let i = 0; i < 5; i++) {
      await verifyCode(jsonReq("/api/auth/verify-code", { email, code: "999999" }));
    }
    const res = await verifyCode(jsonReq("/api/auth/verify-code", { email, code: sentCode }));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/auth/logout", () => {
  it("clears the session cookie", async () => {
    cookieStore.set(SESSION_COOKIE_NAME, "some-token");
    const res = await logout();
    expect(res.status).toBe(200);
    expect(cookieStore.has(SESSION_COOKIE_NAME)).toBe(false);
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";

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

import {
  generateOtpCode,
  hashOtpCode,
  verifyOtpCode,
  signSession,
  verifySession,
  setSessionCookie,
  clearSessionCookie,
  getSession,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

beforeEach(() => {
  cookieStore.clear();
});

describe("generateOtpCode", () => {
  it("always returns a 6-digit zero-padded string", () => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.000005);
    expect(generateOtpCode()).toBe("000005");
    randomSpy.mockRestore();
  });

  it("produces only digit characters across many samples", () => {
    for (let i = 0; i < 50; i++) {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);
    }
  });
});

describe("hashOtpCode / verifyOtpCode", () => {
  it("verifies a matching code and rejects a mismatched one", async () => {
    const hash = await hashOtpCode("123456");
    await expect(verifyOtpCode("123456", hash)).resolves.toBe(true);
    await expect(verifyOtpCode("654321", hash)).resolves.toBe(false);
  });
});

describe("signSession / verifySession", () => {
  it("round-trips a valid payload", async () => {
    const token = await signSession({ userId: "u1", email: "a@b.com" });
    const payload = await verifySession(token);
    expect(payload).toEqual({ userId: "u1", email: "a@b.com" });
  });

  it("rejects a garbage token", async () => {
    await expect(verifySession("not-a-real-token")).resolves.toBeNull();
  });

  it("rejects a tampered token", async () => {
    const token = await signSession({ userId: "u1", email: "a@b.com" });
    const tampered = token.slice(0, -2) + "xx";
    await expect(verifySession(tampered)).resolves.toBeNull();
  });

  it("rejects a well-signed token whose payload is missing the expected fields", async () => {
    const { SignJWT } = await import("jose");
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const token = await new SignJWT({ foo: "bar" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(secret);
    await expect(verifySession(token)).resolves.toBeNull();
  });

  it("throws when JWT_SECRET is not set", async () => {
    const original = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    try {
      await expect(signSession({ userId: "u1", email: "a@b.com" })).rejects.toThrow("JWT_SECRET is not set");
    } finally {
      process.env.JWT_SECRET = original;
    }
  });
});

describe("session cookie helpers", () => {
  it("sets then reads a valid session via the cookie", async () => {
    const token = await signSession({ userId: "u2", email: "c@d.com" });
    await setSessionCookie(token);
    expect(cookieStore.get(SESSION_COOKIE_NAME)).toBe(token);

    const session = await getSession();
    expect(session).toEqual({ userId: "u2", email: "c@d.com" });
  });

  it("returns null when no cookie is set", async () => {
    await expect(getSession()).resolves.toBeNull();
  });

  it("clears the session cookie", async () => {
    const token = await signSession({ userId: "u3", email: "e@f.com" });
    await setSessionCookie(token);
    await clearSessionCookie();
    expect(cookieStore.has(SESSION_COOKIE_NAME)).toBe(false);
    await expect(getSession()).resolves.toBeNull();
  });
});

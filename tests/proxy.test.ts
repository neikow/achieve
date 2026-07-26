import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, verifySession: vi.fn() };
});
import { verifySession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { proxy } from "@/proxy";

function makeReq(pathname: string, cookieToken?: string) {
  const headers: Record<string, string> = {};
  if (cookieToken) headers.cookie = `${SESSION_COOKIE_NAME}=${cookieToken}`;
  return new NextRequest(new URL(pathname, "http://localhost"), { headers } as never);
}

function isPassthrough(res: Response) {
  return res.headers.get("x-middleware-next") === "1";
}

beforeEach(() => {
  vi.mocked(verifySession).mockReset();
});

describe("proxy", () => {
  it("lets /login through without checking a session", async () => {
    const res = await proxy(makeReq("/login"));
    expect(isPassthrough(res)).toBe(true);
    expect(verifySession).not.toHaveBeenCalled();
  });

  it("lets /api/auth/* through without checking a session", async () => {
    const res = await proxy(makeReq("/api/auth/request-code"));
    expect(isPassthrough(res)).toBe(true);
    expect(verifySession).not.toHaveBeenCalled();
  });

  it("redirects an unauthenticated page request to /login", async () => {
    const res = await proxy(makeReq("/tree"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/login");
  });

  it("redirects when the session cookie fails verification", async () => {
    vi.mocked(verifySession).mockResolvedValue(null);
    const res = await proxy(makeReq("/tree", "bad-token"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/login");
  });

  it("passes through a protected page with a valid session", async () => {
    vi.mocked(verifySession).mockResolvedValue({ userId: "u1", email: "a@b.com" });
    const res = await proxy(makeReq("/tree", "good-token"));
    expect(isPassthrough(res)).toBe(true);
  });

  it("returns 401 json for an unauthenticated protected api request", async () => {
    const res = await proxy(makeReq("/api/nodes"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("passes through a protected api request with a valid session", async () => {
    vi.mocked(verifySession).mockResolvedValue({ userId: "u1", email: "a@b.com" });
    const res = await proxy(makeReq("/api/nodes", "good-token"));
    expect(isPassthrough(res)).toBe(true);
  });
});

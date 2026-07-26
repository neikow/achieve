import { describe, it, expect, vi, afterEach } from "vitest";

const sendMail = vi.fn().mockResolvedValue(undefined);
const createTransport = vi.fn(() => ({ sendMail }));

vi.mock("nodemailer", () => ({
  default: { createTransport: (...args: unknown[]) => createTransport(...args) },
}));

import { sendOtpEmail } from "@/lib/mailer";

afterEach(() => {
  vi.unstubAllEnvs();
  sendMail.mockClear();
  createTransport.mockClear();
});

describe("sendOtpEmail", () => {
  it("logs to the console instead of sending mail outside production", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await sendOtpEmail("dev@example.com", "654321");

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("654321"));
    expect(createTransport).not.toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("sends via SMTP transport in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SMTP_FROM", "Achieve <no-reply@achieve.dev>");

    await sendOtpEmail("prod@example.com", "111222");

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const args = sendMail.mock.calls[0][0];
    expect(args.to).toBe("prod@example.com");
    expect(args.from).toBe("Achieve <no-reply@achieve.dev>");
    expect(args.subject).toContain("111222");
    expect(args.text).toContain("111222");
    expect(args.html).toContain("111222");
  });

  it("falls back to SMTP_USER as the from address when SMTP_FROM is unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SMTP_USER", "fallback@example.com");
    const originalFrom = process.env.SMTP_FROM;
    delete process.env.SMTP_FROM;

    try {
      await sendOtpEmail("prod2@example.com", "333444");
      const args = sendMail.mock.calls[0][0];
      expect(args.from).toBe("fallback@example.com");
    } finally {
      if (originalFrom !== undefined) process.env.SMTP_FROM = originalFrom;
    }
  });

  it("marks the transport secure on port 465", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SMTP_PORT", "465");

    await sendOtpEmail("secure@example.com", "555666");

    const transportArgs = createTransport.mock.calls[0][0] as { port: number; secure: boolean };
    expect(transportArgs.port).toBe(465);
    expect(transportArgs.secure).toBe(true);
  });

  it("defaults to port 587 (non-secure) when SMTP_PORT is unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const originalPort = process.env.SMTP_PORT;
    delete process.env.SMTP_PORT;

    try {
      await sendOtpEmail("defaultport@example.com", "777888");
      const transportArgs = createTransport.mock.calls[0][0] as { port: number; secure: boolean };
      expect(transportArgs.port).toBe(587);
      expect(transportArgs.secure).toBe(false);
    } finally {
      if (originalPort !== undefined) process.env.SMTP_PORT = originalPort;
    }
  });
});

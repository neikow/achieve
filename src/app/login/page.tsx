"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import TextField from "@/components/ui/TextField";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function requestCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/request-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Failed to send code");
      }
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Invalid code");
      }
      router.push("/tree");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface-raised p-8 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
        <h1 className="mb-1 text-2xl font-semibold text-ink">Achieve</h1>
        <p className="mb-6 text-sm text-ink-muted">
          {step === "email" ? "Sign in with your email" : `Enter the code sent to ${email}`}
        </p>

        {step === "email" ? (
          <form onSubmit={requestCode} className="space-y-4">
            <TextField
              type="email"
              required
              autoFocus
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {error && <p className="text-sm text-danger-400">{error}</p>}
            <Button type="submit" variant="primary" disabled={loading} className="w-full">
              {loading ? "Sending…" : "Send code"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="space-y-4">
            <TextField
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              required
              autoFocus
              maxLength={6}
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="text-center text-lg tracking-widest"
            />
            {error && <p className="text-sm text-danger-400">{error}</p>}
            <Button type="submit" variant="primary" disabled={loading} className="w-full">
              {loading ? "Verifying…" : "Verify"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep("email")} className="w-full">
              Use a different email
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";

type Props = {
  error: string | null;
  info: string | null;
};

export default function Toast({ error, info }: Props) {
  return (
    <>
      {error && (
        <div className="animate-fade-in fixed left-1/2 top-4 z-40 flex -translate-x-1/2 items-center gap-2 rounded-md border border-danger-500/40 bg-surface-overlay px-3.5 py-2 text-[0.8125rem] text-danger-400 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
          <AlertTriangle size={15} className="shrink-0" />
          {error}
        </div>
      )}
      {info && (
        <div className="animate-fade-in fixed left-1/2 top-4 z-40 flex -translate-x-1/2 items-center gap-2 rounded-md border border-good-500/40 bg-surface-overlay px-3.5 py-2 text-[0.8125rem] text-good-400 shadow-[0_8px_24px_rgb(0_0_0_/_0.4)]">
          <CheckCircle2 size={15} className="shrink-0" />
          {info}
        </div>
      )}
    </>
  );
}

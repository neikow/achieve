"use client";

import { useCallback, useState } from "react";
import ConfirmPopover from "@/components/ui/ConfirmPopover";

export type ConfirmOptions = { confirmLabel?: string; danger?: boolean };
export type ConfirmFn = (title: string, message: string, options?: ConfirmOptions) => Promise<boolean>;
type ConfirmState = { title: string; message: string; confirmLabel?: string; danger?: boolean; resolve: (ok: boolean) => void };

/**
 * On-brand replacement for window.confirm() — returns a promise so call sites can
 * `if (!(await confirm(...))) return;` exactly like the native dialog, but rendered
 * with the app's own popover instead of an unstyled OS dialog.
 */
export function useConfirm() {
  const [state, setState] = useState<ConfirmState | null>(null);

  const confirm = useCallback((title: string, message: string, options?: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setState({ title, message, ...options, resolve });
    });
  }, []);

  const dialog = state && (
    <ConfirmPopover
      title={state.title}
      message={state.message}
      confirmLabel={state.confirmLabel}
      danger={state.danger}
      onConfirm={() => {
        state.resolve(true);
        setState(null);
      }}
      onCancel={() => {
        state.resolve(false);
        setState(null);
      }}
    />
  );

  return { confirm, dialog };
}

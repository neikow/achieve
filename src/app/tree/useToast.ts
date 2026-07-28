import { useEffect, useState } from "react";

const AUTO_DISMISS_MS = 5000;

/** Shared error/info toast state — auto-dismisses after 5s. Pair with <Toast>. */
export function useToast() {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!errorMsg) return;
    const timer = setTimeout(() => setErrorMsg(null), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [errorMsg]);

  useEffect(() => {
    if (!infoMsg) return;
    const timer = setTimeout(() => setInfoMsg(null), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [infoMsg]);

  return { errorMsg, infoMsg, showError: setErrorMsg, showInfo: setInfoMsg };
}

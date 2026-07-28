import { useEffect, useState } from "react";

const AUTO_DISMISS_MS = 5000;

export type ShowToastFn = (message: string) => void;

/**
 * Error/info toast state, auto-dismissing after 5s. Pair with <Toast>. One instance
 * per page — instantiate it where the page renders <Toast>, then pass showError/showInfo
 * down as props to anything that needs to raise one, rather than instantiating this
 * again elsewhere (two instances means two independently-positioned toasts that can
 * overlap if both fire at once).
 */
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

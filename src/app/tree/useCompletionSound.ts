import { useCallback, useRef } from "react";

// Drop a real sound file at public/complete.mp3 — plays silently (no-op)
// until one exists.
const COMPLETE_SOUND_SRC = "/complete.mp3";

export function useCompletionSound() {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  return useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio(COMPLETE_SOUND_SRC);
    }
    audioRef.current.currentTime = 0;
    audioRef.current.play().catch(() => {
      // No audio file yet, or autoplay blocked — not worth surfacing to the user.
    });
  }, []);
}

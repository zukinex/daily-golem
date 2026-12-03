// Daily Golem — background music hook.
// Track: "Five Armies" by Kevin MacLeod (CC-BY 4.0), 60s loop, file
// public/music.mp3 (same file as the Decentraland original).
// Browsers block autoplay before a user gesture, so playback starts from
// the "Lawan Golem" button click. The header toggle pauses/resumes.

import { useCallback, useRef, useState } from 'react';

const MUSIC_URL = 'music.mp3';
const MUSIC_VOLUME = 0.25;

export const useMusic = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(false);
  const [muted, setMuted] = useState(false);

  // Start the loop (safe to call repeatedly; starts once). Call from a
  // click handler so the browser autoplay policy is satisfied.
  const start = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio(MUSIC_URL);
      audio.loop = true;
      audio.volume = MUSIC_VOLUME;
      audioRef.current = audio;
    }
    if (!mutedRef.current) {
      void audioRef.current.play().catch(() => undefined);
    }
  }, []);

  const toggle = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    const audio = audioRef.current;
    if (audio) {
      if (next) {
        audio.pause();
      } else {
        void audio.play().catch(() => undefined);
      }
    }
  }, []);

  return { start, toggle, muted } as const;
};

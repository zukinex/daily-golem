// Daily Golem — background music hook.
// Track: AI battle loop (Stable Audio, user-owned, commercial use OK),
// 30s loop, file public/audio/golem-battle-loop.mp3. Replaced "Five
// Armies" by Kevin MacLeod (CC-BY 4.0) on 7 Dec 2026 — the old file
// public/music.mp3 is kept in the repo, unused.
// Browsers block autoplay before a user gesture, so playback starts from
// the "Fight Today's Golem" button click. The header toggle
// pauses/resumes. Volume lives in the shared audio manager
// (src/client/audio.ts) so Music / SFX / Voice each have an independent
// control; this hook applies the music volume live when it changes, and
// ducks the music to 30% while an important announcer line plays.

import { useCallback, useEffect, useRef, useState } from 'react';
import { musicVolume, subscribeVolumes, subscribeDucking } from '../audio';

const MUSIC_URL = 'audio/golem-battle-loop.mp3';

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
      audio.volume = musicVolume();
      audioRef.current = audio;
    }
    if (!mutedRef.current) {
      void audioRef.current.play().catch(() => undefined);
    }
  }, []);

  // Apply music volume changes live (AudioControls slider) and ducking
  // (important announcer lines lower the music while they play).
  useEffect(() => {
    const apply = () => {
      const audio = audioRef.current;
      if (audio) audio.volume = musicVolume();
    };
    const unsubVolumes = subscribeVolumes(apply);
    const unsubDucking = subscribeDucking(apply);
    return () => {
      unsubVolumes();
      unsubDucking();
    };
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

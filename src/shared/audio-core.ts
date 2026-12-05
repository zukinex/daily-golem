// Daily Golem — pure audio helpers (no DOM, no browser APIs).
// Lives in shared so the node:test unit tests can import it with the
// `.ts` extension and the node types (same pattern as daily.ts /
// fight.ts). The browser playback layer is src/client/audio.ts.

export type AudioChannel = 'music' | 'sfx' | 'voice';

export type AudioVolumes = Record<AudioChannel, number>;

export const DEFAULT_VOLUMES: AudioVolumes = {
  music: 0.25,
  sfx: 0.8,
  voice: 0.9,
};

export const STORAGE_KEY = 'daily-golem:audio-volumes';

// Tap SFX: 0.2s, designed for frequent repeated playback. Minimum gap
// between two plays — rapid taps stay responsive (~16/s max) but can
// never stack dozens of overlapping instances.
export const TAP_MIN_INTERVAL_MS = 60;

/** Clamp a volume to [0, 1]. Non-finite input falls back to 0. */
export const clampVolume = (v: number): number => {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
};

/**
 * Parse persisted volumes. Unknown, missing, or out-of-range channels
 * fall back to their default — a corrupt/partial stored value can never
 * break audio.
 */
export const parseStoredVolumes = (raw: string | null): AudioVolumes => {
  if (raw === null) return { ...DEFAULT_VOLUMES };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_VOLUMES };
    }
    const record = parsed as Record<string, unknown>;
    const out: AudioVolumes = { ...DEFAULT_VOLUMES };
    (Object.keys(DEFAULT_VOLUMES) as AudioChannel[]).forEach((channel) => {
      const value = record[channel];
      if (typeof value === 'number' && Number.isFinite(value)) {
        out[channel] = clampVolume(value);
      }
    });
    return out;
  } catch {
    return { ...DEFAULT_VOLUMES };
  }
};

/**
 * Throttle predicate for the tap SFX: play when at least
 * TAP_MIN_INTERVAL_MS has passed since the last play, or when the
 * clock moved backwards (never block forever on a skewed clock).
 */
export const shouldPlayTap = (
  lastPlayedAt: number,
  now: number
): boolean => now < lastPlayedAt || now - lastPlayedAt >= TAP_MIN_INTERVAL_MS;

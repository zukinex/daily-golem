// Daily Golem — pure audio helpers (no DOM, no browser APIs).
// Lives in shared so the node:test unit tests can import it with the
// `.ts` extension and the node types (same pattern as daily.ts /
// fight.ts). The browser playback layer is src/client/audio.ts.

export type AudioChannel = 'music' | 'sfx' | 'voice';

export type AudioVolumes = Record<AudioChannel, number>;

/** Bella announcer line keys (Bella is the only announcer). */
export type VoiceKey =
  | 'prepareBattle'
  | 'golemAwakens'
  | 'armorShattered'
  | 'coreExposed'
  | 'finishIt'
  | 'doubleHit'
  | 'tripleHit'
  | 'criticalImpact'
  | 'devastatingBlow'
  | 'victory'
  | 'golemDefeated'
  | 'youHaveFallen';

/**
 * Voice priority (1 = highest). Order from the 6 Dec audio spec:
 * 1 Victory / You Have Fallen, 3 Golem Defeated, 4 Crystal Breaking /
 * Critical Impact, 6 combo announcements. The remaining lines are
 * placed by the same logic: core-exposed is a major event (4),
 * armor-shattered is combat-level (5), the rest are callouts (6).
 * A new line interrupts a playing line only when its priority is
 * higher than (or equal to) the playing line's.
 */
export const VOICE_PRIORITIES: Record<VoiceKey, number> = {
  victory: 1,
  youHaveFallen: 1,
  golemDefeated: 3,
  criticalImpact: 4,
  devastatingBlow: 4,
  coreExposed: 4,
  armorShattered: 5,
  prepareBattle: 6,
  golemAwakens: 6,
  finishIt: 6,
  doubleHit: 6,
  tripleHit: 6,
};

/** SFX names and their priorities (1 = highest, same scale as voice). */
export type SfxName =
  | 'tap'
  | 'heavy'
  | 'dodge'
  | 'playerHit'
  | 'crystalBreaking'
  | 'coreExplosion';

export const SFX_PRIORITIES: Record<SfxName, number> = {
  coreExplosion: 2,
  crystalBreaking: 4,
  heavy: 5,
  dodge: 5,
  playerHit: 5,
  tap: 7,
};

/** Max simultaneous SFX (voice channel is separate, single-instance). */
export const MAX_SFX_CONCURRENT = 4;

/** Music duck factor while an important announcer line plays. */
export const DUCK_FACTOR = 0.3;

/** Voice lines that may only play once per fight. */
export const ONE_TIME_VOICE_KEYS: ReadonlySet<VoiceKey> = new Set([
  'golemAwakens',
  'coreExposed',
  'finishIt',
]);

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

/**
 * Tap pitch variation: ±3% around 1.0, so rapid repeated taps do not
 * sound identical. `random` is injected so tests can pass a fixed
 * source; callers pass Math.random.
 */
export const tapPlaybackRate = (random: () => number): number =>
  0.97 + random() * 0.06;

/**
 * Voice interruption rule: a new line plays when nothing is playing,
 * or when its priority is higher than (or equal to) the playing line's.
 * A lower-priority line never interrupts a more important one.
 */
export const shouldInterruptVoice = (
  currentPriority: number | null,
  isPlaying: boolean,
  newPriority: number
): boolean =>
  !isPlaying || currentPriority === null || newPriority <= currentPriority;

/**
 * Voice starvation guard (8 Dec 2026): a line that is still buffering
 * (currentTime 0, readyState < HAVE_FUTURE_DATA) has not sounded yet —
 * a pause + src swap on the shared voice element aborts its pending
 * load, so it never sounds, and the next line aborts the same way.
 * Drop the new line instead, unless it is strictly more important
 * (lower priority number) than the buffering line. Equal priority
 * (e.g. combo 6 vs combo 6) must NOT interrupt a buffering line.
 */
export const shouldDropVoiceForBuffering = (
  currentPriority: number | null,
  isBuffering: boolean,
  newPriority: number
): boolean =>
  isBuffering && currentPriority !== null && newPriority >= currentPriority;

/**
 * Voice play-error ownership rule (6 Dec 2026 AbortError fix).
 * A play() promise may clean up the voice channel (clear the current
 * priority, un-duck the music) only when it still owns the channel:
 * its generation is the newest, and the failure is real. An
 * AbortError means the line was interrupted by a newer line (pause +
 * src change on the shared element), so the newer line already owns
 * the priority and ducking — a stale promise must never clear them.
 * A genuine failure of the current line (e.g. autoplay blocked)
 * still clears the channel so a later line can start cleanly.
 */
export const shouldClearVoiceOnPlayError = (
  err: unknown,
  generation: number,
  currentGeneration: number
): boolean => {
  if (generation !== currentGeneration) return false;
  if (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    err.name === 'AbortError'
  ) {
    return false;
  }
  return true;
};

export type SfxPoolDecision =
  | { action: 'play' }
  | { action: 'skip' }
  | { action: 'steal'; stealPriority: number };

/**
 * SFX concurrency rule: play while a slot is free; when the pool is
 * full, a new sound may only steal the lowest-priority playing slot
 * (highest priority number) when it outranks it, otherwise it is
 * skipped. `playingPriorities` lists the priorities currently sounding.
 */
export const sfxPoolDecision = (
  playingPriorities: number[],
  newPriority: number,
  maxConcurrent: number
): SfxPoolDecision => {
  if (playingPriorities.length < maxConcurrent) return { action: 'play' };
  const worst = Math.max(...playingPriorities);
  if (newPriority < worst) return { action: 'steal', stealPriority: worst };
  return { action: 'skip' };
};

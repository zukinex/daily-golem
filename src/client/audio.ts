// Daily Golem — game audio manager (music + SFX + voice).
//
// Three independent channels, each with its own volume (0-1) persisted
// in localStorage:
//   - music: the AI battle loop (owned by useMusic, volume read here)
//   - sfx:   short effects. A small pool (MAX_SFX_CONCURRENT = 4) with
//            priorities: a high-priority sound may steal the lowest
//            slot when the pool is full; a low-priority one is skipped.
//   - voice: Bella announcer lines, single channel with priorities:
//            a new line plays only when it outranks (or equals) the
//            playing line, so VO10 Victory and VO11 Golem Defeated can
//            never overlap — and a combo callout can never cut off an
//            important line. Important lines (priority <= 3) duck the
//            music to 30% while they play.
//
// Bella is the only announcer. The Charon (Gemini) and Kore (Gemini)
// voice files were deleted 6 Dec 2026; no code references them.
// Pure helpers (volume clamp/parse, tap throttle, pitch range, priority
// rules) live in src/shared/audio-core.ts and are unit-tested there.
// Which sounds fire for which game moment is decided by
// src/shared/fight-audio.ts (state-transition derivation, unit-tested).
// Audio elements are created lazily inside functions (never at module
// top level).

import {
  clampVolume,
  parseStoredVolumes,
  shouldPlayTap,
  tapPlaybackRate,
  shouldInterruptVoice,
  shouldDropVoiceForBuffering,
  shouldClearVoiceOnPlayError,
  sfxPoolDecision,
  DEFAULT_VOLUMES,
  STORAGE_KEY,
  TAP_MIN_INTERVAL_MS,
  VOICE_PRIORITIES,
  SFX_PRIORITIES,
  MAX_SFX_CONCURRENT,
  DUCK_FACTOR,
} from '../shared/audio-core';
import type {
  AudioChannel,
  AudioVolumes,
  VoiceKey,
  SfxName,
} from '../shared/audio-core';
import type { FightAudioEvent } from '../shared/fight-audio';

export type { AudioChannel, AudioVolumes, VoiceKey, SfxName } from '../shared/audio-core';

/** Voice lines duck the music when their priority is at most this. */
const DUCK_PRIORITY_MAX = 3;

export const TAP_SFX_URL = 'audio/player-tap-attack.mp3';
export const HEAVY_SFX_URL = 'audio/heavy-attack.mp3';
export const DODGE_SFX_URL = 'audio/player-dodge.mp3';
export const PLAYER_HIT_SFX_URL = 'audio/player-hit.mp3';
export const CRYSTAL_BREAKING_SFX_URL = 'audio/crystal-breaking.mp3';
export const CORE_EXPLOSION_SFX_URL = 'audio/core-explosion.mp3';

export const SFX_URLS: Record<SfxName, string> = {
  tap: TAP_SFX_URL,
  heavy: HEAVY_SFX_URL,
  dodge: DODGE_SFX_URL,
  playerHit: PLAYER_HIT_SFX_URL,
  crystalBreaking: CRYSTAL_BREAKING_SFX_URL,
  coreExplosion: CORE_EXPLOSION_SFX_URL,
};

export const VOICE_URLS: Record<VoiceKey, string> = {
  prepareBattle: 'audio/announcer/elevenlabs/vo-01-prepare-battle-bella.mp3',
  golemAwakens: 'audio/announcer/elevenlabs/vo-02-golem-awakens-bella.mp3',
  armorShattered:
    'audio/announcer/elevenlabs/vo-03-armor-shattered-bella.mp3',
  coreExposed: 'audio/announcer/elevenlabs/vo-04-core-exposed-bella.mp3',
  finishIt: 'audio/announcer/elevenlabs/vo-05-finish-it-bella.mp3',
  doubleHit: 'audio/announcer/elevenlabs/vo-06-double-hit-bella.mp3',
  tripleHit: 'audio/announcer/elevenlabs/vo-07-triple-hit-bella.mp3',
  criticalImpact:
    'audio/announcer/elevenlabs/vo-08-critical-impact-bella.mp3',
  devastatingBlow:
    'audio/announcer/elevenlabs/vo-09-devastating-blow-bella.mp3',
  victory: 'audio/announcer/elevenlabs/vo-10-victory-bella.mp3',
  golemDefeated:
    'audio/announcer/elevenlabs/vo-11-golem-defeated-bella.mp3',
  youHaveFallen:
    'audio/announcer/elevenlabs/vo-12-you-have-fallen-bella.mp3',
};

// --- Volume store (module-level, persisted) ---

let cachedVolumes: AudioVolumes | null = null;
const listeners = new Set<() => void>();

const readStoredVolumes = (): AudioVolumes => {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_VOLUMES };
  try {
    return parseStoredVolumes(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULT_VOLUMES };
  }
};

export const getVolumes = (): AudioVolumes => {
  if (cachedVolumes === null) cachedVolumes = readStoredVolumes();
  return cachedVolumes;
};

export const setVolume = (channel: AudioChannel, value: number): void => {
  const next: AudioVolumes = { ...getVolumes(), [channel]: clampVolume(value) };
  cachedVolumes = next;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode / quota: volumes still apply for this session.
    }
  }
  listeners.forEach((cb) => cb());
};

export const subscribeVolumes = (cb: () => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

// --- Music ducking (important announcer lines lower the music) ---

let ducked = false;
const duckListeners = new Set<() => void>();

export const isMusicDucked = (): boolean => ducked;

export const subscribeDucking = (cb: () => void): (() => void) => {
  duckListeners.add(cb);
  return () => {
    duckListeners.delete(cb);
  };
};

const setMusicDucked = (value: boolean): void => {
  if (ducked === value) return;
  ducked = value;
  duckListeners.forEach((cb) => cb());
};

/** Effective music volume: the music slider, ducked while a major line plays. */
export const musicVolume = (): number =>
  getVolumes().music * (ducked ? DUCK_FACTOR : 1);

// --- Playback (browser only; no-ops in node) ---

const elements = new Map<string, HTMLAudioElement>();
let lastTapAt = 0;
let voiceAudio: HTMLAudioElement | null = null;
let currentVoicePriority: number | null = null;
/**
 * Generation counter for the voice channel: every playVoice call takes
 * ownership with a fresh generation. A play() promise from an
 * interrupted line must never clean up the newer line's state (see
 * shouldClearVoiceOnPlayError).
 */
let voiceGeneration = 0;
/** Currently sounding SFX elements and their priorities (the pool). */
const sfxPlaying = new Map<HTMLAudioElement, number>();

const getElement = (url: string): HTMLAudioElement | null => {
  if (typeof Audio === 'undefined') return null;
  const existing = elements.get(url);
  if (existing) return existing;
  const el = new Audio(url);
  el.preload = 'auto';
  el.addEventListener('ended', () => {
    sfxPlaying.delete(el);
  });
  elements.set(url, el);
  return el;
};

const pruneSfxPlaying = (): void => {
  for (const el of sfxPlaying.keys()) {
    if (el.paused || el.ended) sfxPlaying.delete(el);
  }
};

/**
 * Play one SFX through the pool. A sound is skipped only when the pool
 * is full and it does not outrank the lowest-priority sounding slot;
 * a higher-priority sound steals that slot. Never throws.
 */
const playSfx = (
  name: SfxName,
  opts?: { playbackRate?: number }
): void => {
  const el = getElement(SFX_URLS[name]);
  if (el === null) return;
  const priority = SFX_PRIORITIES[name];
  pruneSfxPlaying();
  const decision = sfxPoolDecision(
    [...sfxPlaying.values()],
    priority,
    MAX_SFX_CONCURRENT
  );
  if (decision.action === 'skip') return;
  if (decision.action === 'steal') {
    for (const [playingEl, playingPriority] of sfxPlaying) {
      if (playingPriority === decision.stealPriority) {
        playingEl.pause();
        sfxPlaying.delete(playingEl);
        break;
      }
    }
  }
  el.volume = getVolumes().sfx;
  el.playbackRate = opts?.playbackRate ?? 1;
  el.currentTime = 0;
  sfxPlaying.set(el, priority);
  void el.play().catch(() => {
    sfxPlaying.delete(el);
  });
};

/**
 * Play the tap attack SFX. Throttled to TAP_MIN_INTERVAL_MS so rapid
 * taps and any duplicate event trigger can never stack overlapping
 * sounds, and pitch-varied ±3% per play so repeated taps do not sound
 * identical. Only called for attacks the game accepted (see
 * fight-audio.ts) — never from a bare button press. Never throws.
 */
export const playTap = (): void => {
  const now = Date.now();
  if (!shouldPlayTap(lastTapAt, now)) return;
  lastTapAt = now;
  playSfx('tap', { playbackRate: tapPlaybackRate(Math.random) });
};

/**
 * Play one Bella announcer line. Priority-gated single channel: a new
 * line starts only when nothing is playing, or when it outranks (or
 * equals) the playing line — a combo callout can never cut off
 * Victory, and Victory always cuts in. Important lines (priority <= 3)
 * duck the music while they play. A line that is still buffering
 * (currentTime 0, readyState < HAVE_FUTURE_DATA) is never aborted by
 * an equal- or lower-priority line: on a slow connection the pending
 * load would be killed before the line sounds, and the next line
 * would kill the same way, silencing every line (8 Dec 2026
 * voice-channel starvation). Only a strictly more important line may
 * interrupt a buffering line. Never throws.
 */
export const playVoice = (key: VoiceKey): void => {
  if (typeof Audio === 'undefined') return;
  const priority = VOICE_PRIORITIES[key];
  const playing =
    voiceAudio !== null && !voiceAudio.paused && !voiceAudio.ended;
  if (!shouldInterruptVoice(currentVoicePriority, playing, priority)) return;
  // Voice starvation guard (8 Dec 2026): the element is "playing"
  // from the moment play() is called, but on a slow connection the
  // data may not have arrived yet (currentTime 0, readyState <
  // HAVE_FUTURE_DATA). A pause + src swap now would abort the
  // pending load, so the line never sounds. Drop the new line
  // instead — unless it is strictly more important.
  const buffering =
    voiceAudio !== null &&
    !voiceAudio.ended &&
    voiceAudio.currentTime === 0 &&
    voiceAudio.readyState < 3; // HAVE_FUTURE_DATA
  if (shouldDropVoiceForBuffering(currentVoicePriority, buffering, priority)) {
    return;
  }
  if (voiceAudio === null) {
    voiceAudio = new Audio();
    voiceAudio.preload = 'auto';
    voiceAudio.addEventListener('ended', () => {
      currentVoicePriority = null;
      setMusicDucked(false);
    });
  }
  voiceAudio.pause();
  voiceAudio.src = VOICE_URLS[key];
  voiceAudio.volume = getVolumes().voice;
  voiceAudio.currentTime = 0;
  currentVoicePriority = priority;
  setMusicDucked(priority <= DUCK_PRIORITY_MAX);
  // Ownership: this play() promise may only clean up the channel while
  // it is still the newest line. When a newer line interrupts this one
  // (pause + src change), this promise rejects with AbortError — but
  // the newer line already owns the priority and ducking, so the stale
  // promise must leave them alone. A genuine failure of the current
  // line still clears the channel (see shouldClearVoiceOnPlayError).
  const generation = ++voiceGeneration;
  void voiceAudio.play().catch((err: unknown) => {
    // 8 Dec 2026: log the rejection so a phone failure is observable
    // in devtools instead of silent (the starvation bug was invisible
    // because every aborted line failed quietly).
    console.warn(
      '[voice] play() failed',
      key,
      err instanceof Error ? err.name : String(err)
    );
    if (shouldClearVoiceOnPlayError(err, generation, voiceGeneration)) {
      currentVoicePriority = null;
      setMusicDucked(false);
    }
  });
};

/** Play one derived fight-audio event (see fight-audio.ts). */
export const playFightAudioEvent = (event: FightAudioEvent): void => {
  switch (event.kind) {
    case 'tap':
      playTap();
      break;
    case 'heavy':
      playSfx('heavy');
      break;
    case 'dodge':
      playSfx('dodge');
      break;
    case 'playerHit':
      playSfx('playerHit');
      break;
    case 'crystalBreaking':
      playSfx('crystalBreaking');
      break;
    case 'coreExplosion':
      playSfx('coreExplosion');
      break;
    case 'voice':
      playVoice(event.key);
      break;
  }
};

/**
 * Warm the audio cache for the whole fight (call ONCE at lobby mount;
 * fire-and-forget). Every SFX + voice file is fetched in the
 * background so its first real play has no load delay — the fight
 * lasts ~2 minutes, so later sounds are ready long before they fire.
 * Guarded by a module-level flag: the 18 load() calls must run once
 * per page load, NOT on every Fight tap (8 Dec 2026 — warming on
 * every tap fired 18 simultaneous loads that saturated the slow phone
 * connection exactly when the first announcer line needed to buffer,
 * starving the voice channel so no line ever sounded).
 */
let audioWarmed = false;

export const preloadAudio = (): void => {
  if (audioWarmed) return;
  audioWarmed = true;
  for (const url of [...Object.values(SFX_URLS), ...Object.values(VOICE_URLS)]) {
    const el = getElement(url);
    if (el !== null) el.load();
  }
};

// Re-exported for callers that need the throttle interval.
export { TAP_MIN_INTERVAL_MS };

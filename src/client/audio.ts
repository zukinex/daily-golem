// Daily Golem — game audio manager (music + SFX + voice).
//
// Three independent channels, each with its own volume (0-1) persisted
// in localStorage:
//   - music: the "Five Armies" loop (owned by useMusic, volume read here)
//   - sfx:   short effects, e.g. the tap attack (0.2s, played on every
//            click/tap attack — throttled so rapid taps never stack)
//   - voice: Bella announcer lines (single channel: a new line stops the
//            current one, so VO10 Victory and VO11 Golem Defeated can
//            never play together — VO11 at the fall, VO10 after)
//
// Bella is the only announcer. The Charon (Gemini) and Kore (Gemini)
// voice files were deleted 6 Dec 2026; no code references them.
// Pure helpers (volume clamp/parse, tap throttle) live in
// src/shared/audio-core.ts and are unit-tested there. Audio elements
// are created lazily inside functions (never at module top level).

import {
  clampVolume,
  parseStoredVolumes,
  shouldPlayTap,
  DEFAULT_VOLUMES,
  STORAGE_KEY,
  TAP_MIN_INTERVAL_MS,
} from '../shared/audio-core';
import type { AudioChannel, AudioVolumes } from '../shared/audio-core';

export type { AudioChannel, AudioVolumes } from '../shared/audio-core';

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

export const TAP_SFX_URL = 'audio/player-tap-attack.mp3';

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

// --- Playback (browser only; no-ops in node) ---

const elements = new Map<string, HTMLAudioElement>();
let lastTapAt = 0;
let voiceAudio: HTMLAudioElement | null = null;

const getElement = (url: string): HTMLAudioElement | null => {
  if (typeof Audio === 'undefined') return null;
  const existing = elements.get(url);
  if (existing) return existing;
  const el = new Audio(url);
  el.preload = 'auto';
  elements.set(url, el);
  return el;
};

/**
 * Play the tap attack SFX. Throttled to TAP_MIN_INTERVAL_MS so rapid
 * taps and any duplicate event trigger can never stack overlapping
 * sounds. Safe to call from any click/tap attack handler (a user
 * gesture, so the autoplay policy is satisfied). Never throws.
 */
export const playTap = (): void => {
  const now = Date.now();
  if (!shouldPlayTap(lastTapAt, now)) return;
  lastTapAt = now;
  const el = getElement(TAP_SFX_URL);
  if (el === null) return;
  el.volume = getVolumes().sfx;
  el.currentTime = 0;
  void el.play().catch(() => undefined);
};

/**
 * Play one Bella announcer line. Single voice channel: starting a new
 * line stops whatever is playing, so two lines can never overlap.
 * Never throws.
 */
export const playVoice = (key: VoiceKey): void => {
  if (typeof Audio === 'undefined') return;
  if (voiceAudio === null) {
    voiceAudio = new Audio();
    voiceAudio.preload = 'auto';
  }
  voiceAudio.pause();
  voiceAudio.src = VOICE_URLS[key];
  voiceAudio.volume = getVolumes().voice;
  voiceAudio.currentTime = 0;
  void voiceAudio.play().catch(() => undefined);
};

/** Warm the tap SFX cache (call on fight start; fire-and-forget). */
export const preloadTap = (): void => {
  const el = getElement(TAP_SFX_URL);
  if (el !== null) el.load();
};

// Re-exported for callers that need the throttle interval.
export { TAP_MIN_INTERVAL_MS };

// Daily Golem — pure combat math (no DOM, no timers).
// The client fight loop drives timing; these functions decide damage,
// combo, and surprise-move triggers. Covered by fight.test.ts.
//
// Balance targets (PLAN.md): average player win rate ~60-70% (target only,
// NOT measured yet — tune after the 4 Dec playtest). Tunables live here so
// one file controls the feel of the fight.

import type { Tier } from './daily';

export const PLAYER_MAX_HP = 100;
export const FIGHT_DURATION_MS = 5 * 60 * 1000;
export const CLICK_DAMAGE = 10;
export const HEAVY_DAMAGE = 25;
export const HEAVY_COOLDOWN_MS = 5_000;
export const DODGE_COOLDOWN_MS = 3_000;
/** Invulnerability window after a dodge. */
export const DODGE_WINDOW_MS = 1_000;
export const SPIKE_HP = 30;
/** Body damage multiplier once both spikes are broken (core exposed). */
export const CORE_MULTIPLIER = 2;
/** HP restored when the player smashes a shardling. */
export const SHARDLING_HEAL = 5;
/** Damage a live shardling deals if it reaches the player. */
export const SHARDLING_DAMAGE = 5;
/** Shardlings start spawning this far into the fight (ms). */
export const SHARDLING_FIRST_SPAWN_MS = 8_000;
/** Max live shardlings at once (ambient spawns). */
export const SHARDLING_MAX_LIVE = 4;
/** Ambient shardling spawn interval per phase (ms). */
export const SHARDLING_SPAWN_MS: Record<number, number> = {
  1: 14_000,
  2: 11_000,
  3: 9_000,
};

/** Boss slam interval per phase (ms) — shorter = more aggressive. */
export const BOSS_ATTACK_MS: Record<number, number> = {
  1: 3_500,
  2: 2_800,
  3: 2_200,
};

/** Telegraph warning before a boss attack / surprise move lands (ms). */
export const TELEGRAPH_MS = 1_500;

/** Phase from boss HP fraction: 1 (>2/3), 2 (1/3..2/3), 3 (<=1/3). */
export const phaseForHpFraction = (fraction: number): number =>
  fraction > 2 / 3 ? 1 : fraction > 1 / 3 ? 2 : 3;

/** Combo multiplier from consecutive hits: +1 every 5 hits, capped at x4. */
export const comboMultiplierForHits = (consecutiveHits: number): number =>
  Math.min(4, 1 + Math.floor(consecutiveHits / 5));

export type AttackTarget = 'body' | 'spike-left' | 'spike-right';

/**
 * Damage of one player attack.
 * - Click = 10, heavy = 25 (5s cooldown, client-enforced).
 * - Multiplied by the current combo multiplier.
 * - Body hits deal 2x once both spikes are broken (gold core exposed).
 * - Spike hits always deal flat damage to that spike (no core bonus).
 */
export const damageForAttack = (input: {
  heavy: boolean;
  comboMultiplier: number;
  target: AttackTarget;
  coreExposed: boolean;
}): number => {
  const base = input.heavy ? HEAVY_DAMAGE : CLICK_DAMAGE;
  if (input.target !== 'body') return base * input.comboMultiplier;
  return base * input.comboMultiplier * (input.coreExposed ? CORE_MULTIPLIER : 1);
};

// ---------------------------------------------------------------------------
// Surprise moves (PLAN.md §1 — all telegraphed + dodgeable, never instant kill)
// ---------------------------------------------------------------------------

export type SurpriseKind = 'spawn-minions' | 'lightning' | 'shadow-weapons' | 'fire';

export type SurpriseTrigger = {
  kind: SurpriseKind;
  /** How many minions this trigger spawns (spawn-minions only). */
  minionCount?: number;
  /** How many shadow weapons fly at the player (shadow-weapons only). */
  shadowCount?: number;
};

/**
 * Surprise moves by tier, keyed by boss HP fraction thresholds.
 * - Easy: none — plain fight.
 * - Medium: 50% -> 3 minions; 30% -> lightning strike once.
 * - Hard: 50% -> 5 minions; once those minions are defeated -> 7 shadow
 *   weapons fly at the player (the real weapon stays in the golem's hand);
 *   20% -> fire technique once.
 * `fired` tracks which one-time triggers already happened this fight.
 */
export const surpriseTriggerAt = (input: {
  tier: Tier;
  hpFraction: number;
  fired: { minions50: boolean; lightning30: boolean; fire20: boolean; shadowAfterMinions: boolean };
  /** True once the 50%-HP minion wave has been fully defeated. */
  minionWaveDefeated: boolean;
}): SurpriseTrigger | null => {
  const { tier, hpFraction, fired } = input;
  if (tier === 'easy') return null;
  if (hpFraction <= 0.5 && !fired.minions50) {
    return { kind: 'spawn-minions', minionCount: tier === 'medium' ? 3 : 5 };
  }
  if (tier === 'medium' && hpFraction <= 0.3 && !fired.lightning30) {
    return { kind: 'lightning' };
  }
  if (tier === 'hard') {
    if (fired.minions50 && input.minionWaveDefeated && !fired.shadowAfterMinions) {
      return { kind: 'shadow-weapons', shadowCount: 7 };
    }
    if (hpFraction <= 0.2 && !fired.fire20) {
      return { kind: 'fire' };
    }
  }
  return null;
};

/** Damage of a surprise move if the player fails to dodge it. */
export const surpriseDamage = (kind: SurpriseKind, bossDamage: number): number => {
  switch (kind) {
    case 'lightning':
      return bossDamage + 5;
    case 'fire':
      return bossDamage + 10;
    case 'shadow-weapons':
      // One volley: dodge once to avoid the whole volley.
      return bossDamage + 5;
    case 'spawn-minions':
      return 0;
  }
};

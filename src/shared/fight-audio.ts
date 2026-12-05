// Daily Golem — fight audio events, derived from fight state
// transitions (pure — no DOM, no timers).
//
// The client never plays combat audio from a button press directly:
// every sound is derived by diffing the previous FightState against the
// next one, so a sound only plays when the game actually accepted the
// action and the state proves it:
//   - tap / heavy: boss or spike HP decreased (damage landed). A whiff
//     (out of stamina) or a heavy on cooldown changes no HP, so it is
//     silent. Heavy vs basic comes from the attack the handler recorded.
//   - crystal-breaking: a spike HP crossed to 0 (the armor-breaking
//     moment). First break -> armor-shattered line; the break that
//     exposes the core -> core-exposed line (once, by construction).
//   - double / triple hit: consecutive hits crossed 2 / 3.
//   - finish-it: boss HP crossed below 25% (first time only).
//   - golem-awakens: the first boss telegraph starts (deduped to once
//     per fight by the client — telegraphs recur).
//   - player-hit: player HP decreased (a hit actually landed).
//   - dodge: dodgeReadyAt advanced (dodge accepted; on cooldown the
//     state is unchanged, so it is silent).
//   - core-explosion + golem-defeated: fight status became 'won' (the
//     boss death IS the core explosion — there is no separate explosion
//     animation in the game).
//   - victory / you-have-fallen are NOT derived here: they play at the
//     result screen, after the result is confirmed (see game.tsx).
//
// There is NO critical-hit mechanic in the game (damageForAttack has
// no crit), so critical-impact / devastating-blow have no trigger and
// are intentionally never emitted. Do not invent one — the user forbids
// changing combat mechanics to accommodate audio.

import type { FightState } from './fight';
import type { VoiceKey } from './audio-core';

export type FightAudioEvent =
  | { kind: 'tap' }
  | { kind: 'heavy' }
  | { kind: 'dodge' }
  | { kind: 'playerHit' }
  | { kind: 'crystalBreaking' }
  | { kind: 'coreExplosion' }
  | { kind: 'voice'; key: VoiceKey };

/** Boss HP fraction at which the "finish it" line fires (first time). */
export const FINISH_IT_HP_FRACTION = 0.25;

export const deriveFightAudioEvents = (
  prev: FightState,
  next: FightState,
  input: { lastAttack: 'basic' | 'heavy' | null; bossMaxHp: number }
): FightAudioEvent[] => {
  if (prev === next) return [];
  const events: FightAudioEvent[] = [];

  // 1. Attack landed (damage to boss or a spike). Whiffs and cooldown
  // rejections change no HP, so they stay silent.
  const attackLanded =
    next.bossHp < prev.bossHp ||
    next.spikeLeftHp < prev.spikeLeftHp ||
    next.spikeRightHp < prev.spikeRightHp;
  if (attackLanded) {
    events.push(input.lastAttack === 'heavy' ? { kind: 'heavy' } : { kind: 'tap' });
  }

  // 2. Spike break / core exposed.
  const leftBroke = prev.spikeLeftHp > 0 && next.spikeLeftHp <= 0;
  const rightBroke = prev.spikeRightHp > 0 && next.spikeRightHp <= 0;
  const coreJustExposed =
    !(prev.spikeLeftHp <= 0 && prev.spikeRightHp <= 0) &&
    next.spikeLeftHp <= 0 &&
    next.spikeRightHp <= 0;
  if (leftBroke || rightBroke) {
    events.push({ kind: 'crystalBreaking' });
    events.push({
      kind: 'voice',
      key: coreJustExposed ? 'coreExposed' : 'armorShattered',
    });
  }

  // 3. Combo: consecutive hits crossed 2 (double) or 3 (triple).
  // Only the highest newly reached tier fires, so a jump from 1 to 3
  // plays triple-hit, not both.
  if (next.hits >= 3 && prev.hits < 3) {
    events.push({ kind: 'voice', key: 'tripleHit' });
  } else if (next.hits >= 2 && prev.hits < 2) {
    events.push({ kind: 'voice', key: 'doubleHit' });
  }

  // 4. Finish-it: boss HP crossed below 25% (and the boss is alive).
  if (
    next.bossHp > 0 &&
    prev.bossHp / input.bossMaxHp > FINISH_IT_HP_FRACTION &&
    next.bossHp / input.bossMaxHp <= FINISH_IT_HP_FRACTION
  ) {
    events.push({ kind: 'voice', key: 'finishIt' });
  }

  // 5. First boss telegraph: the golem awakens into action.
  if (prev.telegraph === null && next.telegraph !== null) {
    events.push({ kind: 'voice', key: 'golemAwakens' });
  }

  // 6. Player actually took a hit.
  if (next.playerHp < prev.playerHp) {
    events.push({ kind: 'playerHit' });
  }

  // 7. Dodge accepted (dodgeReadyAt advanced; on cooldown it is not).
  if (next.dodgeReadyAt > prev.dodgeReadyAt) {
    events.push({ kind: 'dodge' });
  }

  // 8. Fight won: the boss death is the core explosion.
  if (prev.status === 'fighting' && next.status === 'won') {
    events.push({ kind: 'coreExplosion' });
    events.push({ kind: 'voice', key: 'golemDefeated' });
  }

  return events;
};

// Daily Golem — pure combat math (no DOM, no timers).
// The client fight loop drives timing; these functions decide damage,
// combo, and surprise-move triggers. Covered by fight.test.ts.
//
// Balance targets (PLAN.md): average player win rate ~60-70% (target only,
// NOT measured yet — tune after the 4 Dec playtest). Tunables live here so
// one file controls the feel of the fight.
// 3 Dec playtest: hard boss (361 HP) died in 21s to pure clicks, so boss
// HP in daily.ts was raised x6 (easy 1500 / medium 1800 / hard 2100) to
// make fights last ~2 min for a casual clicker.
// Calibration sim (3 Dec, after the HP x6): that was NOT enough — a perfect
// spam-clicker still won hard in 19s (300ms pace) / 30s (500ms pace),
// because combo x4 + exposed core 2x makes each click worth up to 80 dmg.
// So attacks now cost stamina (below): sustained DPS is capped at the
// regen rate, and spam-clicking gains nothing over a rhythmic pace.

import type { BossSpec, Tier, Waypoint } from './daily';

export const PLAYER_MAX_HP = 100;
export const FIGHT_DURATION_MS = 5 * 60 * 1000;
export const CLICK_DAMAGE = 10;
export const HEAVY_DAMAGE = 25;
export const HEAVY_COOLDOWN_MS = 5_000;
export const DODGE_COOLDOWN_MS = 3_000;

// ---------------------------------------------------------------------------
// Stamina (3 Dec 2026): every attack costs stamina, it regenerates over
// time, and an attack with too little stamina deals 0 damage (a "whiff").
// Tuning, from the calibration sim (hard 2166 HP, spikes 2x30 HP):
// - Average click over a full fight is ~40 dmg (combo ramp x1->x4, core 2x
//   after both spikes break), so ~56 clicks are needed on hard.
// - Click 10 / heavy 25 costs, regen 5/s -> sustainable 0.5 clicks/s,
//   i.e. ~18 dmg/s sustained -> hard lands at ~2 min (56 clicks x 10
//   stamina = 560; regen over 120s = 600 + the starting 100).
// - A spam-clicker bursts the full bar in ~5s (10 clicks) then whiffs
//   until it regens — same ~18 dmg/s average, so spamming gains nothing.
// - Heavy is exactly as stamina-efficient as clicks (25 dmg / 25 stamina
//   = 10 dmg / 10 stamina, both scaled by combo + core), so it stays a
//   burst tool, not an exploit. Its 5s cooldown also bounds it to 5/s.
// - Easy (1487 HP) needs ~34 clicks (~340 stamina): a casual player
//   clicking ~1/s bursts, waits, bursts, and still wins in ~90-120s.
// - The 5-min limit is never threatened by stamina alone (300s of regen
//   = 1500 stamina, far above the ~560 a hard fight needs).
// ---------------------------------------------------------------------------
/** Stamina bar size. */
export const STAMINA_MAX = 100;
/** Stamina cost of one click attack. */
export const STAMINA_COST_CLICK = 10;
/** Stamina cost of one heavy attack. */
export const STAMINA_COST_HEAVY = 25;
/** Stamina regenerated per second (also while the player is idle). */
export const STAMINA_REGEN_PER_SEC = 5;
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
  return (
    base * input.comboMultiplier * (input.coreExposed ? CORE_MULTIPLIER : 1)
  );
};

// ---------------------------------------------------------------------------
// Surprise moves (PLAN.md §1 — all telegraphed + dodgeable, never instant kill)
// ---------------------------------------------------------------------------

export type SurpriseKind =
  'spawn-minions' | 'lightning' | 'shadow-weapons' | 'fire';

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
  fired: {
    minions50: boolean;
    lightning30: boolean;
    fire20: boolean;
    shadowAfterMinions: boolean;
  };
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
    if (
      fired.minions50 &&
      input.minionWaveDefeated &&
      !fired.shadowAfterMinions
    ) {
      return { kind: 'shadow-weapons', shadowCount: 7 };
    }
    if (hpFraction <= 0.2 && !fired.fire20) {
      return { kind: 'fire' };
    }
  }
  return null;
};

/** Damage of a surprise move if the player fails to dodge it. */
export const surpriseDamage = (
  kind: SurpriseKind,
  bossDamage: number
): number => {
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

// ---------------------------------------------------------------------------
// Fight state machine (pure — no DOM, no timers).
// Moved here from src/client/game.tsx so the full loop (ticks + attacks)
// is unit-testable. The client only drives it with a 100ms interval.
// ---------------------------------------------------------------------------

export type TelegraphKind = 'slam' | 'dash' | 'lightning' | 'fire' | 'shadow';
export type Telegraph = { kind: TelegraphKind; resolveAt: number };
export type Shardling = {
  id: number;
  x: number;
  y: number;
  expireAt: number;
  wave: boolean;
};
export type FloatText = {
  id: number;
  x: number;
  y: number;
  text: string;
  tone: 'dmg' | 'heal' | 'info';
  bornAt: number;
};

export type FightState = {
  status: 'fighting' | 'won' | 'lost';
  bossHp: number;
  playerHp: number;
  spikeLeftHp: number;
  spikeRightHp: number;
  /** Stamina bar 0..STAMINA_MAX — every attack costs, it regens over time. */
  stamina: number;
  hits: number;
  bestCombo: number;
  damageDealt: number;
  shardlingsSmashed: number;
  shardlings: Shardling[];
  golemX: number;
  golemY: number;
  waypointIndex: number;
  telegraph: Telegraph | null;
  nextAttackAt: number;
  nextMoveAt: number;
  nextShardlingAt: number;
  dodgeUntil: number;
  heavyReadyAt: number;
  dodgeReadyAt: number;
  firedMinions50: boolean;
  firedLightning30: boolean;
  firedFire20: boolean;
  firedShadow: boolean;
  waveActive: boolean;
  waveRemaining: number;
  waveDefeated: boolean;
  startedAt: number;
  now: number;
  floats: FloatText[];
  notice: string;
  endReason: string;
  goneUntil: number;
  nextFloatId: number;
  nextShardlingId: number;
};

export const clamp = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, v));

export const initialFight = (
  boss: BossSpec,
  waypoints: Waypoint[],
  now: number
): FightState => {
  const start = waypoints[0] ?? { x: 50, y: 30 };
  return {
    status: 'fighting',
    bossHp: boss.maxHp,
    playerHp: PLAYER_MAX_HP,
    spikeLeftHp: SPIKE_HP,
    spikeRightHp: SPIKE_HP,
    stamina: STAMINA_MAX,
    hits: 0,
    bestCombo: 1,
    damageDealt: 0,
    shardlingsSmashed: 0,
    shardlings: [],
    golemX: start.x,
    golemY: start.y,
    waypointIndex: 0,
    telegraph: null,
    nextAttackAt: now + 3_500,
    nextMoveAt: now + 4_000,
    nextShardlingAt: now + SHARDLING_FIRST_SPAWN_MS,
    dodgeUntil: 0,
    heavyReadyAt: 0,
    dodgeReadyAt: 0,
    firedMinions50: false,
    firedLightning30: false,
    firedFire20: false,
    firedShadow: false,
    waveActive: false,
    waveRemaining: 0,
    waveDefeated: false,
    startedAt: now,
    now,
    floats: [],
    notice: 'Click the golem to attack!',
    endReason: '',
    goneUntil: 0,
    nextFloatId: 1,
    nextShardlingId: 1,
  };
};

export const spawnShardlings = (
  state: FightState,
  count: number,
  wave: boolean,
  now: number
): FightState => {
  const made: Shardling[] = [];
  for (let i = 0; i < count; i++) {
    made.push({
      id: state.nextShardlingId + i,
      x: clamp(state.golemX + (Math.random() * 36 - 18), 8, 92),
      y: clamp(state.golemY + (Math.random() * 24 - 6), 10, 78),
      expireAt: now + (wave ? 5_000 : 3_500),
      wave,
    });
  }
  return {
    ...state,
    shardlings: [...state.shardlings, ...made],
    nextShardlingId: state.nextShardlingId + count,
  };
};

export const stepFight = (
  prev: FightState,
  now: number,
  boss: BossSpec,
  waypoints: Waypoint[]
): FightState => {
  if (prev.status !== 'fighting') return prev;
  let s: FightState = { ...prev, now };

  // 0. Stamina regenerates with elapsed time (100ms client ticks).
  const dtSec = Math.max(0, (now - prev.now) / 1000);
  s = {
    ...s,
    stamina: Math.min(
      STAMINA_MAX,
      s.stamina + STAMINA_REGEN_PER_SEC * dtSec
    ),
  };

  // Time up = loss.
  if (now - s.startedAt >= FIGHT_DURATION_MS) {
    return {
      ...s,
      status: 'lost',
      endReason: "Time's up! The golem still stands.",
    };
  }

  const hpFraction = s.bossHp / boss.maxHp;
  const phase = phaseForHpFraction(hpFraction);

  // 1. Surprise moves (only when no telegraph is active).
  if (!s.telegraph) {
    const trigger = surpriseTriggerAt({
      tier: boss.tier,
      hpFraction,
      fired: {
        minions50: s.firedMinions50,
        lightning30: s.firedLightning30,
        fire20: s.firedFire20,
        shadowAfterMinions: s.firedShadow,
      },
      minionWaveDefeated: s.waveDefeated,
    });
    if (trigger) {
      if (trigger.kind === 'spawn-minions') {
        const count = trigger.minionCount ?? 3;
        s = spawnShardlings(s, count, true, now);
        s = {
          ...s,
          firedMinions50: true,
          waveActive: true,
          waveRemaining: count,
          waveDefeated: false,
          notice: `The golem summons ${count} minions! Smash them!`,
        };
      } else if (trigger.kind === 'lightning') {
        s = {
          ...s,
          firedLightning30: true,
          telegraph: { kind: 'lightning', resolveAt: now + TELEGRAPH_MS },
          notice: 'LIGHTNING! The golem slams the ground — DODGE!',
        };
      } else if (trigger.kind === 'fire') {
        s = {
          ...s,
          firedFire20: true,
          telegraph: { kind: 'fire', resolveAt: now + TELEGRAPH_MS },
          notice: 'FIRE TECHNIQUE! DODGE!',
        };
      } else if (trigger.kind === 'shadow-weapons') {
        s = {
          ...s,
          firedShadow: true,
          telegraph: { kind: 'shadow', resolveAt: now + TELEGRAPH_MS },
          notice: 'Shadow weapons fly! DODGE!',
        };
      }
    }
  }

  // 2. Resolve an expired telegraph.
  if (s.telegraph && now >= s.telegraph.resolveAt) {
    const kind = s.telegraph.kind;
    const dodged = now < s.dodgeUntil;
    let damage = 0;
    if (kind === 'slam' || kind === 'dash') damage = boss.bossDamage;
    else if (kind === 'lightning')
      damage = surpriseDamage('lightning', boss.bossDamage);
    else if (kind === 'fire') damage = surpriseDamage('fire', boss.bossDamage);
    else if (kind === 'shadow')
      damage = surpriseDamage('shadow-weapons', boss.bossDamage);
    if (dodged) {
      s = { ...s, telegraph: null, notice: 'Dodged! Attack avoided.' };
    } else {
      s = {
        ...s,
        telegraph: null,
        playerHp: Math.max(0, s.playerHp - damage),
        hits: 0,
        notice: `Took ${damage} damage! Combo reset.`,
      };
    }
    s = { ...s, nextAttackAt: now + (BOSS_ATTACK_MS[phase] ?? 3_000) };
    if (s.playerHp <= 0) {
      return { ...s, status: 'lost', endReason: 'Your HP is gone!' };
    }
  }

  // 3. Schedule the next boss attack (slam; phase 2 dashes at the player).
  if (!s.telegraph && now >= s.nextAttackAt) {
    if (phase === 2) {
      s = {
        ...s,
        telegraph: { kind: 'dash', resolveAt: now + TELEGRAPH_MS },
        golemX: 50,
        golemY: 72,
        notice: 'The golem charges at you! DODGE!',
      };
    } else {
      s = {
        ...s,
        telegraph: { kind: 'slam', resolveAt: now + TELEGRAPH_MS },
        notice:
          phase === 3
            ? 'Golem leaps! It will slam the ground — DODGE!'
            : 'The golem is about to attack! DODGE!',
      };
    }
  }

  // 4. Movement between seeded waypoints (phase 3 teleports).
  if (now >= s.nextMoveAt) {
    const interval = phase === 1 ? 4_000 : phase === 2 ? 3_000 : 2_500;
    if (phase === 3) {
      const idx = Math.floor(Math.random() * waypoints.length);
      const point = waypoints[idx] ?? { x: 50, y: 30 };
      s = {
        ...s,
        waypointIndex: idx,
        golemX: point.x,
        golemY: point.y,
        goneUntil: now + 350,
        nextMoveAt: now + interval,
      };
    } else {
      const idx = (s.waypointIndex + 1) % waypoints.length;
      const point = waypoints[idx] ?? { x: 50, y: 30 };
      s = {
        ...s,
        waypointIndex: idx,
        golemX: point.x,
        golemY: point.y,
        nextMoveAt: now + interval,
      };
    }
  }

  // 5. Ambient shardling spawn.
  if (
    now >= s.nextShardlingAt &&
    s.shardlings.length < SHARDLING_MAX_LIVE &&
    now - s.startedAt >= SHARDLING_FIRST_SPAWN_MS
  ) {
    s = spawnShardlings(s, 1, false, now);
    s = { ...s, nextShardlingAt: now + (SHARDLING_SPAWN_MS[phase] ?? 12_000) };
  }

  // 6. Shardlings that reach the player deal damage, then disappear.
  // Wave minions that expire (not smashed) still end the wave: the wave is
  // over either way, so the shadow-weapons trigger can fire afterwards.
  // (Before this fix an ignored wave left waveActive stuck true forever and
  // waveDefeated false, so shadow weapons could never trigger.)
  const expired = s.shardlings.filter((sh) => now >= sh.expireAt);
  if (expired.length > 0) {
    const dodged = now < s.dodgeUntil;
    const damage = dodged ? 0 : expired.length * SHARDLING_DAMAGE;
    const expiredWave = expired.filter((sh) => sh.wave).length;
    let waveRemaining = s.waveRemaining;
    let waveActive = s.waveActive;
    let waveDefeated = s.waveDefeated;
    if (s.waveActive && expiredWave > 0) {
      waveRemaining = Math.max(0, waveRemaining - expiredWave);
      if (waveRemaining <= 0) {
        waveActive = false;
        waveDefeated = true;
      }
    }
    const waveJustEnded = s.waveActive && !waveActive;
    s = {
      ...s,
      shardlings: s.shardlings.filter((sh) => now < sh.expireAt),
      playerHp: Math.max(0, s.playerHp - damage),
      hits: damage > 0 ? 0 : s.hits,
      waveRemaining,
      waveActive,
      waveDefeated,
      notice: waveJustEnded
        ? 'Minion wave cleared!'
        : dodged
          ? 'Dodged! Shardling missed.'
          : `Shardling attacks! -${damage} HP.`,
    };
    if (s.playerHp <= 0) {
      return { ...s, status: 'lost', endReason: 'Your HP is gone!' };
    }
  }

  // 7. Fade old floating damage numbers.
  s = { ...s, floats: s.floats.filter((f) => now - f.bornAt < 900) };

  return s;
};

export const applyAttack = (
  prev: FightState,
  input: {
    target: AttackTarget;
    heavy: boolean;
    now: number;
    x: number;
    y: number;
  },
  waypoints: Waypoint[]
): FightState => {
  if (prev.status !== 'fighting') return prev;
  if (input.heavy && input.now < prev.heavyReadyAt) return prev;
  // Stamina gate: an attack that cannot be paid for is a whiff — 0 damage,
  // no combo built, no stamina spent. The float + notice tell the player
  // why their clicks stopped landing (the UI bar flashes red too).
  const staminaCost = input.heavy ? STAMINA_COST_HEAVY : STAMINA_COST_CLICK;
  if (prev.stamina < staminaCost) {
    return {
      ...prev,
      floats: [
        ...prev.floats,
        {
          id: prev.nextFloatId,
          x: input.x,
          y: input.y,
          text: 'OUT OF STAMINA',
          tone: 'info' as const,
          bornAt: input.now,
        },
      ],
      nextFloatId: prev.nextFloatId + 1,
      notice: 'OUT OF STAMINA! Wait for stamina to recover...',
    };
  }
  const multiplier = comboMultiplierForHits(prev.hits);
  const coreExposed = prev.spikeLeftHp <= 0 && prev.spikeRightHp <= 0;
  const damage = damageForAttack({
    heavy: input.heavy,
    comboMultiplier: multiplier,
    target: input.target,
    coreExposed,
  });
  let s: FightState = {
    ...prev,
    stamina: prev.stamina - staminaCost,
    hits: prev.hits + 1,
    bestCombo: Math.max(prev.bestCombo, multiplier),
    floats: [
      ...prev.floats,
      {
        id: prev.nextFloatId,
        x: input.x,
        y: input.y,
        text: `-${damage}`,
        tone: 'dmg' as const,
        bornAt: input.now,
      },
    ],
    nextFloatId: prev.nextFloatId + 1,
  };
  if (input.heavy) s = { ...s, heavyReadyAt: input.now + HEAVY_COOLDOWN_MS };
  if (input.target === 'body') {
    s = {
      ...s,
      bossHp: Math.max(0, s.bossHp - damage),
      damageDealt: s.damageDealt + damage,
    };
  } else {
    const wasLeft = input.target === 'spike-left';
    const prevSpikeHp = wasLeft ? prev.spikeLeftHp : prev.spikeRightHp;
    const remaining = Math.max(0, prevSpikeHp - damage);
    s = wasLeft
      ? { ...s, spikeLeftHp: remaining }
      : { ...s, spikeRightHp: remaining };
    if (remaining <= 0 && prevSpikeHp > 0) {
      const bothBroken = s.spikeLeftHp <= 0 && s.spikeRightHp <= 0;
      // The golem leaps back when a spike breaks.
      const idx = (s.waypointIndex + 3) % waypoints.length;
      const point = waypoints[idx] ?? { x: 50, y: 30 };
      s = {
        ...s,
        waypointIndex: idx,
        golemX: point.x,
        golemY: point.y,
        nextMoveAt: input.now + 2_500,
        notice: bothBroken
          ? 'Spike broken! Golden core exposed — body damage 2x!'
          : 'Spike broken! The golem retreats.',
      };
    }
  }
  if (s.bossHp <= 0) {
    return { ...s, status: 'won', endReason: 'Golem defeated!' };
  }
  return s;
};

export const applyDodge = (prev: FightState, now: number): FightState => {
  if (prev.status !== 'fighting' || now < prev.dodgeReadyAt) return prev;
  return {
    ...prev,
    dodgeUntil: now + DODGE_WINDOW_MS,
    dodgeReadyAt: now + DODGE_COOLDOWN_MS,
    notice: 'Dodge!',
  };
};

export const applySmash = (
  prev: FightState,
  id: number,
  now: number
): FightState => {
  if (prev.status !== 'fighting') return prev;
  const target = prev.shardlings.find((sh) => sh.id === id);
  if (!target) return prev;
  let s: FightState = {
    ...prev,
    shardlings: prev.shardlings.filter((sh) => sh.id !== id),
    playerHp: Math.min(PLAYER_MAX_HP, prev.playerHp + SHARDLING_HEAL),
    shardlingsSmashed: prev.shardlingsSmashed + 1,
    floats: [
      ...prev.floats,
      {
        id: prev.nextFloatId,
        x: target.x,
        y: target.y,
        text: `+${SHARDLING_HEAL} HP`,
        tone: 'heal' as const,
        bornAt: now,
      },
    ],
    nextFloatId: prev.nextFloatId + 1,
  };
  if (target.wave) {
    const remaining = s.waveRemaining - 1;
    s = { ...s, waveRemaining: remaining };
    if (remaining <= 0) {
      s = {
        ...s,
        waveActive: false,
        waveDefeated: true,
        notice: 'All minions defeated!',
      };
    }
  }
  return s;
};

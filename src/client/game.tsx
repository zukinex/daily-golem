// Daily Golem — the game.
// One boss per day (same for everyone), 1 fight per player per day.
// Fight: click the golem to attack (10 dmg), heavy attack (25 dmg, 5s
// cooldown), dodge (3s cooldown, 1s invulnerability). Combo x1-x4 every
// 5 consecutive hits, reset when hit. Break both shoulder spikes (30 HP)
// to expose the gold core: body damage 2x. 3 phases, shardlings, 5-min
// limit. Surprise moves are telegraphed + dodgeable, never instant kill.
//
// The fight loop is a pure state machine (stepFight / applyAttack /
// applyDodge / applySmash) driven by a 100ms interval — no physics,
// positions are arena percents animated with CSS transitions.

import './index.css';

import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { showShareSheet, showToast } from '@devvit/web/client';
import { useGame } from './hooks/useGame';
import { GolemSvg } from './components/GolemSvg';
import type { GolemVisualState } from './components/GolemSvg';
import {
  ELEMENT_COLORS,
  getWaypoints,
  scoreFor,
} from '../shared/daily';
import type { BossSpec, Waypoint, XpBreakdown } from '../shared/daily';
import {
  BOSS_ATTACK_MS,
  CORE_MULTIPLIER,
  DODGE_COOLDOWN_MS,
  DODGE_WINDOW_MS,
  FIGHT_DURATION_MS,
  HEAVY_COOLDOWN_MS,
  PLAYER_MAX_HP,
  SHARDLING_DAMAGE,
  SHARDLING_FIRST_SPAWN_MS,
  SHARDLING_HEAL,
  SHARDLING_MAX_LIVE,
  SHARDLING_SPAWN_MS,
  SPIKE_HP,
  TELEGRAPH_MS,
  comboMultiplierForHits,
  damageForAttack,
  phaseForHpFraction,
  surpriseDamage,
  surpriseTriggerAt,
} from '../shared/fight';
import type { FightResult, InitResponse, LeaderboardEntry, PlayerState, SubmitResultResponse } from '../shared/api';

// ---------------------------------------------------------------------------
// Fight state machine (pure functions)
// ---------------------------------------------------------------------------

type TelegraphKind = 'slam' | 'dash' | 'lightning' | 'fire' | 'shadow';
type Telegraph = { kind: TelegraphKind; resolveAt: number };
type Shardling = { id: number; x: number; y: number; expireAt: number; wave: boolean };
type FloatText = { id: number; x: number; y: number; text: string; tone: 'dmg' | 'heal' | 'info'; bornAt: number };

type FightState = {
  status: 'fighting' | 'won' | 'lost';
  bossHp: number;
  playerHp: number;
  spikeLeftHp: number;
  spikeRightHp: number;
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

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const initialFight = (boss: BossSpec, waypoints: Waypoint[], now: number): FightState => {
  const start = waypoints[0] ?? { x: 50, y: 30 };
  return {
    status: 'fighting',
    bossHp: boss.maxHp,
    playerHp: PLAYER_MAX_HP,
    spikeLeftHp: SPIKE_HP,
    spikeRightHp: SPIKE_HP,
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
    notice: 'Klik golem untuk menyerang!',
    endReason: '',
    goneUntil: 0,
    nextFloatId: 1,
    nextShardlingId: 1,
  };
};

const spawnShardlings = (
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

const stepFight = (prev: FightState, now: number, boss: BossSpec, waypoints: Waypoint[]): FightState => {
  if (prev.status !== 'fighting') return prev;
  let s: FightState = { ...prev, now };

  // Time up = loss.
  if (now - s.startedAt >= FIGHT_DURATION_MS) {
    return { ...s, status: 'lost', endReason: 'Waktu habis! Golem masih berdiri.' };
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
          notice: `Golem memanggil ${count} minion! Hancurkan mereka!`,
        };
      } else if (trigger.kind === 'lightning') {
        s = { ...s, firedLightning30: true, telegraph: { kind: 'lightning', resolveAt: now + TELEGRAPH_MS }, notice: 'PETIR! Golem memukul tanah — DODGE!' };
      } else if (trigger.kind === 'fire') {
        s = { ...s, firedFire20: true, telegraph: { kind: 'fire', resolveAt: now + TELEGRAPH_MS }, notice: 'JURUS API! DODGE!' };
      } else if (trigger.kind === 'shadow-weapons') {
        s = { ...s, firedShadow: true, telegraph: { kind: 'shadow', resolveAt: now + TELEGRAPH_MS }, notice: 'Senjata bayangan melayang! DODGE!' };
      }
    }
  }

  // 2. Resolve an expired telegraph.
  if (s.telegraph && now >= s.telegraph.resolveAt) {
    const kind = s.telegraph.kind;
    const dodged = now < s.dodgeUntil;
    let damage = 0;
    if (kind === 'slam' || kind === 'dash') damage = boss.bossDamage;
    else if (kind === 'lightning') damage = surpriseDamage('lightning', boss.bossDamage);
    else if (kind === 'fire') damage = surpriseDamage('fire', boss.bossDamage);
    else if (kind === 'shadow') damage = surpriseDamage('shadow-weapons', boss.bossDamage);
    if (dodged) {
      s = { ...s, telegraph: null, notice: 'Dodge! Serangan dihindari.' };
    } else {
      s = {
        ...s,
        telegraph: null,
        playerHp: Math.max(0, s.playerHp - damage),
        hits: 0,
        notice: `Kena ${damage} damage! Combo reset.`,
      };
    }
    s = { ...s, nextAttackAt: now + (BOSS_ATTACK_MS[phase] ?? 3_000) };
    if (s.playerHp <= 0) {
      return { ...s, status: 'lost', endReason: 'HP kamu habis!' };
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
        notice: 'Golem menerjang ke arahmu! DODGE!',
      };
    } else {
      s = {
        ...s,
        telegraph: { kind: 'slam', resolveAt: now + TELEGRAPH_MS },
        notice: phase === 3 ? 'Golem melompat! Akan menghantam tanah — DODGE!' : 'Golem akan menyerang! DODGE!',
      };
    }
  }

  // 4. Movement between seeded waypoints (phase 3 teleports).
  if (now >= s.nextMoveAt) {
    const interval = phase === 1 ? 4_000 : phase === 2 ? 3_000 : 2_500;
    if (phase === 3) {
      const idx = Math.floor(Math.random() * waypoints.length);
      const point = waypoints[idx] ?? { x: 50, y: 30 };
      s = { ...s, waypointIndex: idx, golemX: point.x, golemY: point.y, goneUntil: now + 350, nextMoveAt: now + interval };
    } else {
      const idx = (s.waypointIndex + 1) % waypoints.length;
      const point = waypoints[idx] ?? { x: 50, y: 30 };
      s = { ...s, waypointIndex: idx, golemX: point.x, golemY: point.y, nextMoveAt: now + interval };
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
  const expired = s.shardlings.filter((sh) => now >= sh.expireAt);
  if (expired.length > 0) {
    const dodged = now < s.dodgeUntil;
    const damage = dodged ? 0 : expired.length * SHARDLING_DAMAGE;
    s = {
      ...s,
      shardlings: s.shardlings.filter((sh) => now < sh.expireAt),
      playerHp: Math.max(0, s.playerHp - damage),
      hits: damage > 0 ? 0 : s.hits,
      notice: dodged
        ? 'Dodge! Shardling tidak kena.'
        : `Shardling menyerang! -${damage} HP.`,
    };
    if (s.playerHp <= 0) {
      return { ...s, status: 'lost', endReason: 'HP kamu habis!' };
    }
  }

  // 7. Fade old floating damage numbers.
  s = { ...s, floats: s.floats.filter((f) => now - f.bornAt < 900) };

  return s;
};

type AttackTarget = 'body' | 'spike-left' | 'spike-right';

const applyAttack = (
  prev: FightState,
  input: { target: AttackTarget; heavy: boolean; now: number; x: number; y: number },
  waypoints: Waypoint[]
): FightState => {
  if (prev.status !== 'fighting') return prev;
  if (input.heavy && input.now < prev.heavyReadyAt) return prev;
  const multiplier = comboMultiplierForHits(prev.hits);
  const coreExposed = prev.spikeLeftHp <= 0 && prev.spikeRightHp <= 0;
  const damage = damageForAttack({ heavy: input.heavy, comboMultiplier: multiplier, target: input.target, coreExposed });
  let s: FightState = {
    ...prev,
    hits: prev.hits + 1,
    bestCombo: Math.max(prev.bestCombo, multiplier),
    floats: [
      ...prev.floats,
      { id: prev.nextFloatId, x: input.x, y: input.y, text: `-${damage}`, tone: 'dmg' as const, bornAt: input.now },
    ],
    nextFloatId: prev.nextFloatId + 1,
  };
  if (input.heavy) s = { ...s, heavyReadyAt: input.now + HEAVY_COOLDOWN_MS };
  if (input.target === 'body') {
    s = { ...s, bossHp: Math.max(0, s.bossHp - damage), damageDealt: s.damageDealt + damage };
  } else {
    const wasLeft = input.target === 'spike-left';
    const prevSpikeHp = wasLeft ? prev.spikeLeftHp : prev.spikeRightHp;
    const remaining = Math.max(0, prevSpikeHp - damage);
    s = wasLeft ? { ...s, spikeLeftHp: remaining } : { ...s, spikeRightHp: remaining };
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
          ? 'Spike pecah! Core emas terbuka — damage badan 2x!'
          : 'Spike pecah! Golem mundur.',
      };
    }
  }
  if (s.bossHp <= 0) {
    return { ...s, status: 'won', endReason: 'Golem kalah!' };
  }
  return s;
};

const applyDodge = (prev: FightState, now: number): FightState => {
  if (prev.status !== 'fighting' || now < prev.dodgeReadyAt) return prev;
  return { ...prev, dodgeUntil: now + DODGE_WINDOW_MS, dodgeReadyAt: now + DODGE_COOLDOWN_MS, notice: 'Dodge!' };
};

const applySmash = (prev: FightState, id: number, now: number): FightState => {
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
      { id: prev.nextFloatId, x: target.x, y: target.y, text: `+${SHARDLING_HEAL} HP`, tone: 'heal' as const, bornAt: now },
    ],
    nextFloatId: prev.nextFloatId + 1,
  };
  if (target.wave) {
    const remaining = s.waveRemaining - 1;
    s = { ...s, waveRemaining: remaining };
    if (remaining <= 0) {
      s = { ...s, waveActive: false, waveDefeated: true, notice: 'Semua minion kalah!' };
    }
  }
  return s;
};

// ---------------------------------------------------------------------------
// Small UI helpers
// ---------------------------------------------------------------------------

const formatTime = (ms: number): string => {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const swordColorForLevel = (level: number): string =>
  level >= 8 ? '#7dd3fc' : level >= 5 ? '#f97316' : level >= 2 ? '#facc15' : '#d6d3d1';

const telegraphText = (kind: TelegraphKind): string => {
  switch (kind) {
    case 'dash':
      return 'Golem menerjang! DODGE!';
    case 'lightning':
      return 'PETIR! DODGE!';
    case 'fire':
      return 'JURUS API! DODGE!';
    case 'shadow':
      return 'Senjata bayangan! DODGE!';
    case 'slam':
      return 'Golem menyerang! DODGE!';
  }
};

const Leaderboard = ({ entries, highlight }: { entries: LeaderboardEntry[]; highlight: string }) => {
  if (entries.length === 0) {
    return <p className="text-sm text-gray-400">Belum ada yang melawan golem hari ini. Jadilah yang pertama!</p>;
  }
  return (
    <ol className="w-full space-y-1">
      {entries.map((e, i) => (
        <li
          key={`${e.username}-${i}`}
          className={`flex justify-between rounded px-2 py-1 text-sm ${
            e.username === highlight ? 'bg-amber-500/20 text-amber-200 font-bold' : 'bg-white/5 text-gray-200'
          }`}
        >
          <span>
            {i + 1}. u/{e.username} {e.won ? '' : '(kalah)'}
          </span>
          <span>
            {e.score} pts · {formatTime(e.timeMs)}
          </span>
        </li>
      ))}
    </ol>
  );
};

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

const LobbyScreen = ({ init, onFight }: { init: InitResponse; onFight: () => void }) => {
  const { boss, player, leaderboard, yesterdayChampion } = init;
  const colors = ELEMENT_COLORS[boss.element];
  return (
    <div className="flex flex-col items-center gap-4 p-4">
      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <p className="text-xs tracking-widest text-amber-300 uppercase">Boss Hari Ini</p>
        <h2 className="text-2xl font-bold text-white">
          Golem {boss.elementName} <span style={{ color: colors.main }}>●</span>
        </h2>
        <p className="text-sm text-gray-300">
          {boss.tierName} · HP {boss.maxHp} · Senjata: {boss.weapon ?? 'Tinju Kosong'}
        </p>
        <p className="mt-1 text-xs text-gray-400">Set senjata #{boss.setNumber} dari 10 · berubah tiap 3 hari</p>
        {yesterdayChampion && (
          <p className="mt-2 rounded bg-white/5 px-2 py-1 text-sm text-amber-200">
            Juara kemarin: u/{yesterdayChampion.username} — {yesterdayChampion.score} pts
          </p>
        )}
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <div className="flex justify-between text-sm text-gray-200">
          <span>
            u/{player.username} · Level {player.level}
          </span>
          <span>Streak {player.streak} hari</span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded bg-stone-700">
          <div
            className="h-full bg-amber-400"
            style={{ width: `${Math.round((player.xpIntoLevel / player.xpForNextLevel) * 100)}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-gray-400">
          {player.totalXp} XP total · {player.xpIntoLevel}/{player.xpForNextLevel} XP ke level {player.level + 1}
        </p>
        {player.cosmetics.length > 0 && (
          <p className="mt-2 text-xs text-gray-300">Kosmetik terbuka: {player.cosmetics.join(', ')}</p>
        )}
      </div>

      <button
        onClick={onFight}
        className="w-full max-w-md cursor-pointer rounded-full bg-[#d93900] px-6 py-3 text-lg font-bold text-white transition-colors hover:bg-[#c23300]"
      >
        Lawan Golem Hari Ini
      </button>
      <p className="max-w-md text-center text-xs text-gray-400">
        1 fight per hari · klik golem untuk menyerang · pecahkan 2 spike untuk membuka core emas · 5 menit · dodge
        untuk menghindar
      </p>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Leaderboard Hari Ini</h3>
        <Leaderboard entries={leaderboard} highlight={player.username} />
      </div>
    </div>
  );
};

const FightScreen = ({
  init,
  onEnd,
}: {
  init: InitResponse;
  onEnd: (result: FightResult) => void;
}) => {
  const boss = init.boss;
  const waypoints = useMemo(() => getWaypoints(boss.dateKey), [boss.dateKey]);
  const colors = ELEMENT_COLORS[boss.element];
  const [fight, setFight] = useState<FightState>(() => initialFight(boss, waypoints, Date.now()));
  const arenaRef = useRef<HTMLDivElement>(null);
  const endedRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setFight((prev) => stepFight(prev, now, boss, waypoints));
    }, 100);
    return () => clearInterval(id);
  }, [boss, waypoints]);

  useEffect(() => {
    if ((fight.status === 'won' || fight.status === 'lost') && !endedRef.current) {
      endedRef.current = true;
      const timeMs = fight.now - fight.startedAt;
      const timeLeftSec =
        fight.status === 'won' ? Math.max(0, Math.floor((FIGHT_DURATION_MS - timeMs) / 1000)) : 0;
      onEnd({
        won: fight.status === 'won',
        score: scoreFor({
          damageDealt: fight.damageDealt,
          bestComboMultiplier: fight.bestCombo,
          timeLeftSec,
          won: fight.status === 'won',
        }),
        timeMs,
        damageDealt: fight.damageDealt,
        spikesBroken: (fight.spikeLeftHp <= 0 ? 1 : 0) + (fight.spikeRightHp <= 0 ? 1 : 0),
        bestComboMultiplier: fight.bestCombo,
        shardlingsSmashed: fight.shardlingsSmashed,
      });
    }
  }, [fight, onEnd]);

  const phase = phaseForHpFraction(fight.bossHp / boss.maxHp);
  const coreExposed = fight.spikeLeftHp <= 0 && fight.spikeRightHp <= 0;
  const timeLeftMs = Math.max(0, FIGHT_DURATION_MS - (fight.now - fight.startedAt));
  const comboMultiplier = comboMultiplierForHits(fight.hits);
  const dodging = fight.now < fight.dodgeUntil;
  const visualState: GolemVisualState =
    fight.status === 'lost' || fight.status === 'won'
      ? 'dead'
      : fight.now < fight.goneUntil
        ? 'gone'
        : fight.telegraph
          ? 'telegraph'
          : 'idle';

  const arenaClickPos = (e: ReactMouseEvent): { x: number; y: number } => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect) return { x: 50, y: 40 };
    return {
      x: clamp(((e.clientX - rect.left) / rect.width) * 100, 4, 96),
      y: clamp(((e.clientY - rect.top) / rect.height) * 100, 4, 96),
    };
  };

  const attackBody = (e: ReactMouseEvent) => {
    const pos = arenaClickPos(e);
    setFight((prev) => applyAttack(prev, { target: 'body', heavy: false, now: Date.now(), x: pos.x, y: pos.y }, waypoints));
  };
  const attackSpike = (e: ReactMouseEvent, target: 'spike-left' | 'spike-right') => {
    e.stopPropagation();
    const pos = arenaClickPos(e);
    setFight((prev) => applyAttack(prev, { target, heavy: false, now: Date.now(), x: pos.x, y: pos.y }, waypoints));
  };
  const heavyAttack = () => {
    setFight((prev) =>
      applyAttack(prev, { target: 'body', heavy: true, now: Date.now(), x: 50, y: 40 }, waypoints)
    );
  };

  const heavyCooldownSec = Math.max(0, Math.ceil((fight.heavyReadyAt - fight.now) / 1000));
  const dodgeCooldownSec = Math.max(0, Math.ceil((fight.dodgeReadyAt - fight.now) / 1000));

  return (
    <div className="flex flex-col items-center gap-3 p-3">
      {/* Boss + player bars */}
      <div className="w-full max-w-md space-y-1">
        <div className="flex justify-between text-sm font-bold text-white">
          <span>
            Golem {boss.elementName} · {boss.tierName} · Fase {phase}
          </span>
          <span>{formatTime(timeLeftMs)}</span>
        </div>
        <div className="h-4 w-full overflow-hidden rounded bg-stone-700">
          <div
            className="h-full bg-red-500 transition-all duration-200"
            style={{ width: `${(fight.bossHp / boss.maxHp) * 100}%` }}
          />
        </div>
        <p className="text-xs text-gray-300">
          Boss HP {fight.bossHp}/{boss.maxHp} · Spike kiri {Math.max(0, fight.spikeLeftHp)}/30 · Spike kanan{' '}
          {Math.max(0, fight.spikeRightHp)}/30 {coreExposed ? '· CORE TERBUKA — damage 2x!' : ''}
        </p>
        <div className="flex justify-between text-sm text-white">
          <span>
            HP kamu {fight.playerHp}/{PLAYER_MAX_HP}
          </span>
          <span>
            Combo x{comboMultiplier} ({fight.hits} hit) · Skor{' '}
            {scoreFor({ damageDealt: fight.damageDealt, bestComboMultiplier: fight.bestCombo, timeLeftSec: 0, won: false })}
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded bg-stone-700">
          <div
            className="h-full bg-green-500 transition-all duration-200"
            style={{ width: `${(fight.playerHp / PLAYER_MAX_HP) * 100}%` }}
          />
        </div>
      </div>

      {/* Arena */}
      <div
        ref={arenaRef}
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-stone-700"
        style={{ aspectRatio: '4 / 3', background: `radial-gradient(ellipse at 50% 80%, ${colors.main}22, #1c1917 70%)` }}
      >
        {/* rune ring */}
        <div
          className="pointer-events-none absolute rounded-full border-2 opacity-40"
          style={{ left: '8%', right: '8%', top: '12%', bottom: '18%', borderColor: colors.main }}
        />
        {/* telegraph banner */}
        {fight.telegraph && (
          <div className="absolute top-2 right-2 left-2 z-20 animate-pulse rounded bg-red-600 px-3 py-2 text-center font-bold text-white">
            {telegraphText(fight.telegraph.kind)}
          </div>
        )}
        {/* golem */}
        <div
          className="absolute z-10 cursor-pointer"
          style={{
            left: `${fight.golemX}%`,
            top: `${fight.golemY}%`,
            width: '36%',
            aspectRatio: '200 / 215',
            transform: 'translate(-50%, -50%)',
            transition: `left ${fight.telegraph?.kind === 'dash' ? 0.4 : 0.7}s ease, top ${fight.telegraph?.kind === 'dash' ? 0.4 : 0.7}s ease`,
          }}
          onClick={attackBody}
        >
          <GolemSvg
            elementMain={colors.main}
            elementGlow={colors.glow}
            weapon={boss.weapon}
            spikeLeftBroken={fight.spikeLeftHp <= 0}
            spikeRightBroken={fight.spikeRightHp <= 0}
            coreExposed={coreExposed}
            visualState={visualState}
          />
          {/* clickable spike targets */}
          {fight.spikeLeftHp > 0 && (
            <button
              aria-label="Serang spike kiri"
              className="absolute top-[6%] left-[8%] h-[26%] w-[26%] cursor-pointer rounded-full"
              onClick={(e) => attackSpike(e, 'spike-left')}
            />
          )}
          {fight.spikeRightHp > 0 && (
            <button
              aria-label="Serang spike kanan"
              className="absolute top-[6%] right-[8%] h-[26%] w-[26%] cursor-pointer rounded-full"
              onClick={(e) => attackSpike(e, 'spike-right')}
            />
          )}
        </div>
        {/* shardlings */}
        {fight.shardlings.map((sh) => (
          <button
            key={sh.id}
            aria-label="Hancurkan shardling"
            className="absolute z-10 h-8 w-8 animate-bounce cursor-pointer"
            style={{ left: `${sh.x}%`, top: `${sh.y}%`, transform: 'translate(-50%, -50%)' }}
            onClick={(e) => {
              e.stopPropagation();
              setFight((prev) => applySmash(prev, sh.id, Date.now()));
            }}
          >
            <svg viewBox="0 0 24 24" className="h-full w-full">
              <polygon points="12,1 19,12 12,23 5,12" fill={sh.wave ? '#f97316' : '#22d3ee'} stroke="#0e7490" strokeWidth={1.5} />
            </svg>
          </button>
        ))}
        {/* floating damage numbers */}
        {fight.floats.map((f) => (
          <span
            key={f.id}
            className={`pointer-events-none absolute z-20 font-bold ${
              f.tone === 'heal' ? 'text-green-400' : f.tone === 'info' ? 'text-amber-300' : 'text-yellow-300'
            }`}
            style={{ left: `${f.x}%`, top: `${f.y}%`, transform: 'translate(-50%, -50%)' }}
          >
            {f.text}
          </span>
        ))}
        {/* player avatar */}
        <div
          className="absolute bottom-1 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center"
          style={{ transform: `translateX(-50%) ${dodging ? 'translateY(-10px)' : ''}` }}
        >
          <svg viewBox="0 0 40 48" className="h-12 w-10">
            <circle cx={20} cy={10} r={7} fill="#d6d3d1" stroke="#44403c" strokeWidth={2} />
            <rect x={13} y={18} width={14} height={18} rx={5} fill="#78716c" stroke="#44403c" strokeWidth={2} />
            <line
              x1={28}
              y1={20}
              x2={38}
              y2={6}
              stroke={swordColorForLevel(init.player.level)}
              strokeWidth={4}
              strokeLinecap="round"
            />
          </svg>
          <span className="text-[10px] font-bold text-white">KAMU{dodging ? ' · DODGE!' : ''}</span>
        </div>
      </div>

      {/* notice */}
      <p className="h-5 text-center text-sm text-amber-200">{fight.notice}</p>

      {/* controls */}
      <div className="flex w-full max-w-md gap-2">
        <button
          onClick={heavyAttack}
          disabled={fight.now < fight.heavyReadyAt || fight.status !== 'fighting'}
          className="flex-1 cursor-pointer rounded-full bg-amber-600 px-4 py-3 font-bold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Serangan Berat (25){heavyCooldownSec > 0 ? ` · ${heavyCooldownSec}d` : ''}
        </button>
        <button
          onClick={() => setFight((prev) => applyDodge(prev, Date.now()))}
          disabled={fight.now < fight.dodgeReadyAt || fight.status !== 'fighting'}
          className="flex-1 cursor-pointer rounded-full bg-sky-600 px-4 py-3 font-bold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Dodge{dodging ? ' · AKTIF!' : dodgeCooldownSec > 0 ? ` · ${dodgeCooldownSec}d` : ''}
        </button>
      </div>
      <p className="max-w-md text-center text-xs text-gray-400">
        Klik golem = serang (10 dmg) · klik spike kristal di bahu untuk memecahkannya · klik shardling kecil untuk
        menghancurkannya (+5 HP) · core emas terbuka = damage badan {CORE_MULTIPLIER}x!
      </p>
    </div>
  );
};

const ResultScreen = ({
  init,
  result,
  xp,
  player,
}: {
  init: InitResponse;
  result: FightResult;
  xp: XpBreakdown | null;
  player: PlayerState;
}) => {
  const { boss, leaderboard, tomorrowTeaser } = init;
  const share = async () => {
    const text =
      `Daily Golem ${boss.elementName} (${boss.tierName}): ${result.won ? 'MENANG' : 'KALAH'} — ` +
      `skor ${result.score} dalam ${formatTime(result.timeMs)}. ` +
      `Streak ${player.streak} hari, Level ${player.level}. ` +
      `Coba kalahin golem hari ini!`;
    try {
      await showShareSheet({ text, title: 'Daily Golem' });
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        showToast('Hasil disalin — tempel di komentar!');
      } catch {
        showToast('Gagal membagikan — coba lagi.');
      }
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 p-4">
      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <h2 className="text-2xl font-bold text-white">{result.won ? 'Golem Kalah!' : 'Golem Menang Hari Ini'}</h2>
        <p className="text-4xl font-bold text-amber-300">{result.score} pts</p>
        <p className="text-sm text-gray-300">
          Waktu {formatTime(result.timeMs)} · Damage {result.damageDealt} · Spike pecah {result.spikesBroken}/2 ·
          Combo terbaik x{result.bestComboMultiplier} · Shardling dihancurkan {result.shardlingsSmashed}
        </p>
      </div>

      {xp && (
        <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
          <h3 className="mb-1 font-bold text-white">XP +{xp.total}</h3>
          <ul className="text-sm text-gray-300">
            <li>Main hari ini: +{xp.played}</li>
            {xp.win > 0 && <li>Menang: +{xp.win}</li>}
            {xp.spikes > 0 && <li>Spike pecah: +{xp.spikes}</li>}
            {xp.combo > 0 && <li>Combo x4: +{xp.combo}</li>}
            {xp.shardlings > 0 && <li>Shardling: +{xp.shardlings}</li>}
            {xp.streak > 0 && <li>Bonus streak: +{xp.streak}</li>}
          </ul>
          <div className="mt-2 h-2 w-full overflow-hidden rounded bg-stone-700">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${Math.round((player.xpIntoLevel / player.xpForNextLevel) * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-gray-400">
            Level {player.level} · {player.xpIntoLevel}/{player.xpForNextLevel} XP · Streak {player.streak} hari
          </p>
        </div>
      )}

      <button
        onClick={() => void share()}
        className="w-full max-w-md cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white transition-colors hover:bg-[#c23300]"
      >
        Bagikan Hasil ke Komentar
      </button>
      <p className="max-w-md text-center text-xs text-gray-400">
        1 fight per hari — hasilmu sudah terkunci. Balik besok untuk boss baru!
      </p>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <p className="text-xs tracking-widest text-gray-400 uppercase">Besok</p>
        <p className="text-lg font-bold text-white">
          Golem {tomorrowTeaser.elementName} ({tomorrowTeaser.tierName}) bangkit...
        </p>
        <p className="text-xs text-gray-400">Siluetnya masih misteri — cek besok pagi!</p>
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Leaderboard Hari Ini</h3>
        <Leaderboard entries={leaderboard} highlight={player.username} />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// App shell
// ---------------------------------------------------------------------------

type Screen =
  | { name: 'lobby' }
  | { name: 'fight' }
  | { name: 'result'; result: FightResult; xp: XpBreakdown | null; player: PlayerState };

const GameShell = ({
  init,
  submitResult,
  submitting,
}: {
  init: InitResponse;
  submitResult: (result: FightResult) => Promise<SubmitResultResponse | null>;
  submitting: boolean;
}) => {
  const stored = init.player.todayResult;
  const [screen, setScreen] = useState<Screen>(
    stored
      ? { name: 'result', result: stored, xp: stored.xp, player: init.player }
      : { name: 'lobby' }
  );

  const handleEnd = async (result: FightResult) => {
    const res = await submitResult(result);
    if (res) {
      setScreen({ name: 'result', result, xp: res.xp, player: res.player });
    } else {
      // Submit failed (offline?) — show the local result so the player
      // still sees their score; they can retry by reopening the post.
      setScreen({ name: 'result', result, xp: null, player: init.player });
      showToast('Gagal menyimpan hasil — buka lagi post ini untuk coba simpan ulang.');
    }
  };

  return (
    <div className="min-h-screen bg-stone-900 pb-8">
      <header className="flex items-center justify-between px-4 py-3">
        <h1 className="text-xl font-bold text-white">Daily Golem</h1>
        <span className="text-xs text-gray-400">
          u/{init.player.username} · Lv {init.player.level} · Streak {init.player.streak} hari
        </span>
      </header>
      {screen.name === 'lobby' && <LobbyScreen init={init} onFight={() => setScreen({ name: 'fight' })} />}
      {screen.name === 'fight' && <FightScreen init={init} onEnd={(r) => void handleEnd(r)} />}
      {screen.name === 'result' && (
        <ResultScreen init={init} result={screen.result} xp={screen.xp} player={screen.player} />
      )}
      {submitting && <p className="text-center text-sm text-gray-400">Menyimpan hasil...</p>}
      <footer className="mt-6 text-center text-[11px] text-gray-500">
        Port 2D dari Crystal Golem (IP sendiri) · Musik asli: &quot;Five Armies&quot; oleh Kevin MacLeod (CC-BY 4.0)
      </footer>
    </div>
  );
};

export const App = () => {
  const { init, reload, submitResult, submitting } = useGame();

  if (init.status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-stone-900">
        <p className="text-lg font-bold text-white">Memuat Daily Golem...</p>
      </div>
    );
  }
  if (init.status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-stone-900 p-4">
        <p className="text-center text-white">{init.message}</p>
        <button
          onClick={() => void reload()}
          className="cursor-pointer rounded-full bg-[#d93900] px-6 py-2 font-bold text-white"
        >
          Coba Lagi
        </button>
      </div>
    );
  }
  return <GameShell init={init.data} submitResult={submitResult} submitting={submitting} />;
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

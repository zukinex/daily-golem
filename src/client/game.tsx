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
import { navigateTo, showShareSheet, showToast } from '@devvit/web/client';
import { useGame } from './hooks/useGame';
import { useMusic } from './hooks/useMusic';
import { playFightAudioEvent, playVoice, preloadAudio } from './audio';
import { deriveFightAudioEvents } from '../shared/fight-audio';
import { ONE_TIME_VOICE_KEYS } from '../shared/audio-core';
import type { VoiceKey } from '../shared/audio-core';
import { AudioControls } from './components/AudioControls';
import { GolemSprite } from './components/GolemSprite';
import type { GolemVisualState } from './components/GolemSvg';
import { PlayerSprite } from './components/PlayerSprite';
import {
  GOLEM_ARM_LAYER_URLS,
  GOLEM_ARM_LEFT_LAYER_URLS,
  GOLEM_SPRITE_URLS,
  SPRITE_URLS,
  golemArmLeftUrlForState,
  golemArmUrlForState,
  golemBodyNoLeftArmUrlForState,
  golemBodyUrlForState,
  golemCutoutForWeapon,
  golemGripForWeapon,
  golemCutout2ForWeapon,
  golemGrip2ForWeapon,
  golemSpriteForWeapon,
  golemStaticGripForWeapon,
  preloadSprites,
  preloadSpritesAsync,
  usesArmLayer,
  usesLeftArmLayer,
} from './components/spriteAssets';
import {
  ELEMENT_COLORS,
  WEAPON_SPRITE_FILES,
  getWaypoints,
  insertLeaderboardEntry,
  scoreFor,
} from '../shared/daily';
import type { FightHistoryEntry, XpBreakdown } from '../shared/daily';
import {
  CORE_MULTIPLIER,
  FIGHT_DURATION_MS,
  PLAYER_MAX_HP,
  STAMINA_COST_CLICK,
  STAMINA_COST_HEAVY,
  STAMINA_MAX,
  applyAttack,
  applyDodge,
  applySmash,
  clamp,
  comboMultiplierForHits,
  initialFight,
  phaseForHpFraction,
  stepFight,
} from '../shared/fight';
import type { FightState, Telegraph, TelegraphKind } from '../shared/fight';
import type {
  FightResult,
  InitResponse,
  LeaderboardEntry,
  PlayerState,
  SubmitResultResponse,
} from '../shared/api';

// ---------------------------------------------------------------------------
// Small UI helpers
// ---------------------------------------------------------------------------

const formatTime = (ms: number): string => {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "2026-12-03" -> "3 Dec 2026" (falls back to the raw key if unparsable). */
const formatDateKey = (dateKey: string): string => {
  const parts = dateKey.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) return dateKey;
  return `${d} ${MONTHS_EN[(m - 1) % 12] ?? ''} ${y}`;
};

const telegraphText = (kind: TelegraphKind): string => {
  switch (kind) {
    case 'dash':
      return 'Golem charges! DODGE!';
    case 'lightning':
      return 'LIGHTNING! DODGE!';
    case 'fire':
      return 'FIRE TECHNIQUE! DODGE!';
    case 'shadow':
      return 'Shadow weapons! DODGE!';
    case 'slam':
      return 'Golem attacks! DODGE!';
  }
};

const HistoryList = ({ entries }: { entries: FightHistoryEntry[] }) => {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-gray-400">
        No history yet — your first fight will show up here.
      </p>
    );
  }
  return (
    <ol className="w-full space-y-1">
      {entries.map((e) => (
        <li
          key={`${e.dateKey}-${e.submittedAt}`}
          className="flex justify-between gap-2 rounded bg-white/5 px-2 py-1 text-sm text-gray-200"
        >
          <span>
            {formatDateKey(e.dateKey)} · {e.elementName} Golem ({e.tierName}){' '}
            {e.won ? '· Won' : '· Lost'}
          </span>
          <span className="shrink-0">
            {e.score} pts · {formatTime(e.timeMs)}
          </span>
        </li>
      ))}
    </ol>
  );
};

const Leaderboard = ({
  entries,
  highlight,
}: {
  entries: LeaderboardEntry[];
  highlight: string;
}) => {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-gray-400">
        Nobody has fought the golem today yet. Be the first!
      </p>
    );
  }
  return (
    <ol className="w-full space-y-1">
      {entries.map((e, i) => (
        <li
          key={`${e.username}-${i}`}
          className={`flex justify-between rounded px-2 py-1 text-sm ${
            e.username === highlight
              ? 'bg-amber-500/20 text-amber-200 font-bold'
              : 'bg-white/5 text-gray-200'
          }`}
        >
          <span>
            {i + 1}. u/{e.username} {e.won ? '' : '(lost)'}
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

const LobbyScreen = ({
  init,
  onFight,
  testWeapon,
  onPickWeapon,
}: {
  init: InitResponse;
  onFight: () => void;
  /** TEST-ONLY picked weapon: undefined = today's weapon, null = bare fists. */
  testWeapon: string | null | undefined;
  onPickWeapon: (weapon: string | null | undefined) => void;
}) => {
  const { boss, player, leaderboard, yesterdayChampion } = init;
  const colors = ELEMENT_COLORS[boss.element];
  // TEST-ONLY weapon picker (7 Dec 2026): the 12 weapon names come
  // from WEAPON_SPRITE_FILES so the list can never drift from the
  // shipped art. Rendered only when allowReplay is true (the test
  // flag); with the flag off this whole card disappears and the
  // fight always uses today's date-based weapon.
  const weaponNames = Object.keys(WEAPON_SPRITE_FILES);
  const effectiveWeapon =
    testWeapon === undefined
      ? (boss.weapon ?? 'Bare Fists')
      : (testWeapon ?? 'Bare Fists');
  const pickButton = (
    label: string,
    value: string | null | undefined,
    selected: boolean
  ) => (
    <button
      key={label}
      onClick={() => onPickWeapon(value)}
      className={`cursor-pointer rounded-full px-3 py-2 text-sm font-bold transition-colors ${
        selected
          ? 'bg-amber-500 text-stone-900'
          : 'bg-white/10 text-white hover:bg-white/20'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-col items-center gap-4 p-4">
      {init.allowReplay && (
        <p className="w-full max-w-md rounded-full bg-amber-500/20 px-3 py-1 text-center text-xs font-bold text-amber-200">
          TEST MODE — you can play as many times as you like today (the 1
          fight/day lock is temporarily off)
        </p>
      )}
      {init.allowReplay && (
        <div className="w-full max-w-md rounded-2xl border border-amber-500/50 bg-stone-800 p-4 shadow-lg">
          <p className="text-xs font-bold tracking-widest text-amber-300 uppercase">
            TEST — Weapon Picker (test build only)
          </p>
          <p className="mt-1 text-xs text-gray-400">
            Pick the weapon for your next fight. Today&apos;s boss normally
            uses {boss.weapon ?? 'Bare Fists'}.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {pickButton(
              "Today's Weapon",
              undefined,
              testWeapon === undefined
            )}
            {pickButton('Bare Fists', null, testWeapon === null)}
            {weaponNames.map((name) =>
              pickButton(name, name, testWeapon === name)
            )}
          </div>
          <p className="mt-2 text-center text-xs font-bold text-amber-200">
            Fight will use: {effectiveWeapon}
          </p>
        </div>
      )}
      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <p className="text-xs tracking-widest text-amber-300 uppercase">
          Today&apos;s Boss
        </p>
        <h2 className="text-2xl font-bold text-white">
          {boss.elementName} Golem <span style={{ color: colors.main }}>●</span>
        </h2>
        <p className="text-sm text-gray-300">
          {boss.tierName} · HP {boss.maxHp} · Weapon:{' '}
          {boss.weapon ?? 'Bare Fists'}
        </p>
        <p className="mt-1 text-xs text-gray-400">
          Weapon set #{boss.setNumber} of 10 · changes every 3 days
        </p>
        {yesterdayChampion && (
          <p className="mt-2 rounded bg-white/5 px-2 py-1 text-sm text-amber-200">
            Yesterday&apos;s Champion: u/{yesterdayChampion.username} —{' '}
            {yesterdayChampion.score} pts
          </p>
        )}
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <div className="flex justify-between text-sm text-gray-200">
          <span>
            u/{player.username} · Level {player.level}
          </span>
          <span>Streak {player.streak} days</span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded bg-stone-700">
          <div
            className="h-full bg-amber-400"
            style={{
              width: `${Math.round((player.xpIntoLevel / player.xpForNextLevel) * 100)}%`,
            }}
          />
        </div>
        <p className="mt-1 text-xs text-gray-400">
          {player.totalXp} total XP · {player.xpIntoLevel}/
          {player.xpForNextLevel} XP to level {player.level + 1}
        </p>
        {player.cosmetics.length > 0 && (
          <p className="mt-2 text-xs text-gray-300">
            Unlocked cosmetics: {player.cosmetics.join(', ')}
          </p>
        )}
      </div>

      <button
        onClick={onFight}
        className="w-full max-w-md cursor-pointer rounded-full bg-[#d93900] px-6 py-3 text-lg font-bold text-white transition-colors hover:bg-[#c23300]"
      >
        Fight Today&apos;s Golem
      </button>
      <p className="max-w-md text-center text-xs text-gray-400">
        1 fight per day · click the golem to attack (uses stamina) ·
        break 2 spikes to open the golden core · 5 minutes · dodge to
        evade
      </p>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Today&apos;s Leaderboard</h3>
        <Leaderboard entries={leaderboard} highlight={player.username} />
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">History</h3>
        <HistoryList entries={init.history} />
      </div>
    </div>
  );
};

/** Opening countdown: 1s per number (3-2-1), then FIGHT. */
const COUNTDOWN_STEP_MS = 1000;
/** How long the FIGHT banner stays up (attacks are already live). */
const FIGHT_HOLD_MS = 700;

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
  const [fight, setFight] = useState<FightState>(() =>
    initialFight(boss, waypoints, Date.now())
  );
  const arenaRef = useRef<HTMLDivElement>(null);
  const endedRef = useRef(false);
  // Fight audio (6 Dec 2026): sounds are NEVER played from a button
  // press directly. Handlers only record which attack was attempted;
  // a state-diff effect below derives every sound from the actual
  // fight-state transition, so a sound only plays when the game
  // accepted the action (whiffs and cooldown rejections stay silent).
  const lastAttackKindRef = useRef<'basic' | 'heavy' | null>(null);
  const prevFightRef = useRef(fight);
  const playedVoiceRef = useRef(new Set<VoiceKey>());
  // Attack animation: incremented on every attack attempt — drives the
  // player lunge, the sword swing + slash trail, and the golem hit flash.
  // (The old build had no visible swing at all; the user reported it.)
  // NOTE (8 Dec 2026, v13): attackAnim NO LONGER drives the golem's
  // weapon swing — that is bossSwing below. The player lunge / player
  // sword swing stay here, so the two attacks read differently.
  const [attackAnim, setAttackAnim] = useState<{
    id: number;
    heavy: boolean;
  } | null>(null);
  const [hitFlashKey, setHitFlashKey] = useState(0);
  // Boss-attack swing (8 Dec 2026, v13): the golem's weapon swings when
  // the GOLEM attacks (a new telegraph starts), not when the player
  // clicks — so the player can tell a golem attack from a player
  // attack. Heavy = a surprise-move telegraph (lightning / fire /
  // shadow); slam / dash use the basic arc. The swing spans the 1.5s
  // telegraph (see index.css golem-arm-swing-boss). The ref tracks the
  // last telegraph so a new one (different resolveAt) increments the
  // id exactly once — the 100ms fight ticks keep the same telegraph
  // object, and StrictMode double-effects see the same resolveAt.
  const [bossSwing, setBossSwing] = useState<{
    id: number;
    heavy: boolean;
  } | null>(null);
  const prevTelegraphRef = useRef<Telegraph | null>(null);
  useEffect(() => {
    const prev = prevTelegraphRef.current;
    prevTelegraphRef.current = fight.telegraph;
    const t = fight.telegraph;
    if (t && (!prev || prev.resolveAt !== t.resolveAt)) {
      setBossSwing((a) => ({
        id: (a?.id ?? 0) + 1,
        heavy:
          t.kind === 'lightning' || t.kind === 'fire' || t.kind === 'shadow',
      }));
    }
  }, [fight.telegraph]);
  // Loading gate (5 Dec 2026): the arena only appears once the required
  // character assets are ready — today's golem sprite (the weapon
  // full-body render, or the base intact sprite on easy days), the
  // player sprite, and the arena background. Until then a loading
  // state shows and NO character renders at all, so the old SVG
  // characters can never flash at game start, on restart, or on
  // re-entry. Sprites are preloaded in GameShell (lobby) and the
  // splash, so the gate usually resolves instantly; the state sprites
  // (spike break / core expose) warm in the background and never
  // block the gate.
  const [assetsReady, setAssetsReady] = useState(false);
  const [arenaBgFailed, setArenaBgFailed] = useState(false);
  // Opening countdown (6 Dec 2026): 3-2-1-FIGHT before the player can
  // act. The 5-minute clock starts at FIGHT, and the boss AI + all
  // combat input stay inert until then. The countdown is pure UI
  // state — the fight state machine (fight.ts) is untouched.
  const [countdown, setCountdown] = useState<'3' | '2' | '1' | 'FIGHT' | null>(
    null
  );
  const [fightLive, setFightLive] = useState(false);
  const fightLiveRef = useRef(false);
  const golemSprite =
    golemSpriteForWeapon(boss.weapon) ?? SPRITE_URLS.golemIntact;
  // A3 prototype: a cutout weapon (Crystal Sword) uses the base intact
  // sprite + the cutout layer, never the full-body weapon render — so
  // the gate waits for those two instead of the full-body render.
  // Revision C: the grip layer (hand + handle) is waited on too, so
  // it cannot pop in a frame late.
  const weaponCutout = golemCutoutForWeapon(boss.weapon);
  const weaponGrip = golemGripForWeapon(boss.weapon);
  // Twin Crystal Swords: a second cutout/grip pair (left-hand sword).
  const weaponCutout2 = golemCutout2ForWeapon(boss.weapon);
  const weaponGrip2 = golemGrip2ForWeapon(boss.weapon);
  // Two-handed weapon (8 Dec 2026, v14: Stone Mace only): the static
  // left-fist grip, waited on too so it cannot pop in a frame late.
  const weaponStaticGrip = golemStaticGripForWeapon(boss.weapon);
  // Separate arm layer (11 Dec 2026 pilot): the fight starts intact,
  // so the gate waits for the intact body + arm layers (the other
  // states are preloaded from the lobby mount below). Left-arm
  // weapons (v15: Spiked Chain / Crystal Scythe) wait for the
  // intact LEFT body + arm layers instead.
  const weaponUsesArm = usesArmLayer(boss.weapon);
  const weaponUsesLeftArm = usesLeftArmLayer(boss.weapon);

  useEffect(() => {
    let cancelled = false;
    preloadSprites(GOLEM_SPRITE_URLS);
    preloadSpritesAsync([
      ...(weaponCutout
        ? [
            ...(weaponUsesLeftArm
              ? [
                  golemBodyNoLeftArmUrlForState('intact'),
                  golemArmLeftUrlForState('intact'),
                ]
              : weaponUsesArm
                ? [
                    golemBodyUrlForState('intact'),
                    golemArmUrlForState('intact'),
                  ]
                : [SPRITE_URLS.golemIntact]),
            weaponCutout,
            ...(weaponGrip ? [weaponGrip] : []),
            ...(weaponCutout2 ? [weaponCutout2] : []),
            ...(weaponGrip2 ? [weaponGrip2] : []),
            ...(weaponStaticGrip ? [weaponStaticGrip] : []),
          ]
        : [golemSprite]),
      SPRITE_URLS.playerIdle,
      SPRITE_URLS.arenaBg,
    ])
      .then(() => {
        if (cancelled) return;
        // The 5-minute clock does NOT start here: it starts at FIGHT,
        // after the opening countdown (see below), so neither the
        // loading time nor the countdown eats into the fight.
        setAssetsReady(true);
      })
      // preloadSpritesAsync never rejects (it resolves on error too),
      // but the promise must still have a rejection handler.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [golemSprite, weaponCutout, weaponGrip, weaponCutout2, weaponGrip2, weaponStaticGrip, weaponUsesArm, weaponUsesLeftArm, boss, waypoints]);

  // Opening countdown driver: once the arena is ready, step 3-2-1
  // (1s each) then FIGHT (held briefly). Cleanup is StrictMode-safe:
  // the cancelled flag + clearTimeout stop a stale chain, and the
  // go-live effect below is guarded by fightLiveRef so FIGHT's
  // one-time actions can never run twice.
  useEffect(() => {
    if (!assetsReady) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const steps: Array<'3' | '2' | '1' | 'FIGHT'> = ['3', '2', '1', 'FIGHT'];
    const showStep = (index: number) => {
      if (cancelled) return;
      if (index >= steps.length) {
        setCountdown(null);
        return;
      }
      // noUncheckedIndexedAccess: an index read is T | undefined.
      const step = steps[index];
      if (step === undefined) return;
      setCountdown(step);
      timer = setTimeout(
        () => showStep(index + 1),
        step === 'FIGHT' ? FIGHT_HOLD_MS : COUNTDOWN_STEP_MS
      );
    };
    showStep(0);
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [assetsReady]);

  // FIGHT: the fight goes live exactly once per FightScreen. The
  // 5-minute clock starts here (not at the loading gate), the boss AI
  // interval starts (see below), attacks unlock, and the golem-awakens
  // line plays. VO01 (prepare-battle) started ~3s earlier in the
  // lobby and lasts 1.52s, so it has always finished by now — VO02
  // can never interrupt it.
  useEffect(() => {
    if (countdown !== 'FIGHT' || fightLiveRef.current) return;
    fightLiveRef.current = true;
    setFightLive(true);
    setFight(initialFight(boss, waypoints, Date.now()));
    playVoice('golemAwakens');
  }, [countdown, boss, waypoints]);

  useEffect(() => {
    if (!assetsReady || !fightLive) return;
    const id = setInterval(() => {
      const now = Date.now();
      setFight((prev) => stepFight(prev, now, boss, waypoints));
    }, 100);
    return () => clearInterval(id);
  }, [assetsReady, fightLive, boss, waypoints]);

  useEffect(() => {
    if (
      (fight.status === 'won' || fight.status === 'lost') &&
      !endedRef.current
    ) {
      endedRef.current = true;
      const timeMs = fight.now - fight.startedAt;
      const timeLeftSec =
        fight.status === 'won'
          ? Math.max(0, Math.floor((FIGHT_DURATION_MS - timeMs) / 1000))
          : 0;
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
        spikesBroken:
          (fight.spikeLeftHp <= 0 ? 1 : 0) + (fight.spikeRightHp <= 0 ? 1 : 0),
        bestComboMultiplier: fight.bestCombo,
        shardlingsSmashed: fight.shardlingsSmashed,
      });
    }
  }, [fight, onEnd]);

  // Derive fight audio from state transitions (see fight-audio.ts).
  // Runs after every fight change: attack handlers, the 100ms loop,
  // dodge/smash. One-time announcer lines (core-exposed, finish-it)
  // are deduped here so repeated state updates can never replay them.
  // golem-awakens is NOT derived here: it plays once at FIGHT in the
  // opening countdown (see above), not on the first telegraph.
  useEffect(() => {
    const prev = prevFightRef.current;
    prevFightRef.current = fight;
    if (prev === fight) return;
    const lastAttack = lastAttackKindRef.current;
    lastAttackKindRef.current = null;
    const events = deriveFightAudioEvents(prev, fight, {
      lastAttack,
      bossMaxHp: boss.maxHp,
    });
    for (const event of events) {
      if (
        event.kind === 'voice' &&
        ONE_TIME_VOICE_KEYS.has(event.key) &&
        playedVoiceRef.current.has(event.key)
      ) {
        continue;
      }
      if (event.kind === 'voice') playedVoiceRef.current.add(event.key);
      playFightAudioEvent(event);
    }
  }, [fight, boss.maxHp]);

  const phase = phaseForHpFraction(fight.bossHp / boss.maxHp);
  const coreExposed = fight.spikeLeftHp <= 0 && fight.spikeRightHp <= 0;
  // Before FIGHT the clock has not started: show the full 5:00.
  const timeLeftMs = !fightLive
    ? FIGHT_DURATION_MS
    : Math.max(0, FIGHT_DURATION_MS - (fight.now - fight.startedAt));
  const comboMultiplier = comboMultiplierForHits(fight.hits);
  const dodging = fight.now < fight.dodgeUntil;
  // Exhausted = not enough stamina for even one click: attacks whiff.
  const staminaExhausted = fight.stamina < STAMINA_COST_CLICK;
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
    // No combat input before FIGHT (opening countdown).
    if (!fightLive) return;
    // Record the attempted attack; the state-diff effect plays the tap
    // SFX only if the game accepts it (enough stamina). A whiff stays
    // silent.
    lastAttackKindRef.current = 'basic';
    const pos = arenaClickPos(e);
    setAttackAnim((a) => ({ id: (a?.id ?? 0) + 1, heavy: false }));
    if (fight.stamina >= STAMINA_COST_CLICK) {
      setHitFlashKey((k) => k + 1);
    }
    setFight((prev) =>
      applyAttack(
        prev,
        { target: 'body', heavy: false, now: Date.now(), x: pos.x, y: pos.y },
        waypoints
      )
    );
  };
  const attackSpike = (
    e: ReactMouseEvent,
    target: 'spike-left' | 'spike-right'
  ) => {
    e.stopPropagation();
    // No combat input before FIGHT (opening countdown).
    if (!fightLive) return;
    // Record the attempted attack (see attackBody).
    lastAttackKindRef.current = 'basic';
    const pos = arenaClickPos(e);
    setAttackAnim((a) => ({ id: (a?.id ?? 0) + 1, heavy: false }));
    if (fight.stamina >= STAMINA_COST_CLICK) {
      setHitFlashKey((k) => k + 1);
    }
    setFight((prev) =>
      applyAttack(
        prev,
        { target, heavy: false, now: Date.now(), x: pos.x, y: pos.y },
        waypoints
      )
    );
  };
  const heavyAttack = () => {
    // No combat input before FIGHT (opening countdown).
    if (!fightLive) return;
    // Record the attempted heavy; the state-diff effect plays the
    // heavy-attack SFX only if it lands (enough stamina + off
    // cooldown). On cooldown or out of stamina it stays silent.
    lastAttackKindRef.current = 'heavy';
    setAttackAnim((a) => ({ id: (a?.id ?? 0) + 1, heavy: true }));
    if (
      fight.stamina >= STAMINA_COST_HEAVY &&
      fight.now >= fight.heavyReadyAt
    ) {
      setHitFlashKey((k) => k + 1);
    }
    setFight((prev) =>
      applyAttack(
        prev,
        { target: 'body', heavy: true, now: Date.now(), x: 50, y: 40 },
        waypoints
      )
    );
  };

  const heavyCooldownSec = Math.max(
    0,
    Math.ceil((fight.heavyReadyAt - fight.now) / 1000)
  );
  const dodgeCooldownSec = Math.max(
    0,
    Math.ceil((fight.dodgeReadyAt - fight.now) / 1000)
  );

  // Loading state: no character, no arena, no placeholder golem or
  // player renders until the required sprites are ready.
  if (!assetsReady) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4">
        <p className="text-lg font-bold text-white">
          Loading today&apos;s golem...
        </p>
        <p className="text-sm text-gray-400">
          Warming up the arena — one moment.
        </p>
      </div>
    );
  }

  return (
    // Mobile fight layout (5 Dec 2026, revised 7 Dec 2026, v6
    // compact-block 7 Dec 2026): this column is COMPACT — its height
    // is the sum of its children, never stretched to the viewport.
    // v4 failed on the real phone (7 Dec 12:24): the shell was
    // h-svh, but svh inside the Devvit iframe is TALLER than the
    // visible area, so the flex-1 arena wrapper stretched, the arena
    // sat centred in a huge black gap, and the buttons sat below the
    // fold (arena 493 device px, Dodge blue px = 0, same as v3).
    // Viewport units cannot be trusted for the shell height here.
    // So the column does not fill anything: bars + arena + buttons
    // stack as a short block (~660px at max-w-2xl) at the top, and
    // the buttons sit right below the arena, always in the visible
    // area. The arena itself is still capped by the viewport (see
    // below) so short modals shrink it instead of pushing buttons
    // off-screen. Bottom padding clears the Android gesture bar /
    // iPhone home indicator via the safe-area inset. The column is
    // max-w-2xl (was max-w-md) so the arena is bigger in wide
    // expanded/desktop viewports; narrow phones are unchanged
    // (w-full). Desktop/tablet keep working: the same column just
    // has more room, and the arena stays 3/2.
    <div className="flex w-full flex-col items-center gap-1.5 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:gap-2">
      {/* Boss + player bars — shrink-0 so they are never compressed */}
      <div className="w-full max-w-2xl shrink-0 space-y-0.5">
        <div className="flex justify-between text-sm font-bold text-white">
          <span>
            {boss.elementName} Golem · {boss.tierName} · Phase {phase}
          </span>
          <span>{formatTime(timeLeftMs)}</span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded bg-stone-700">
          <div
            className="h-full bg-red-500 transition-all duration-200"
            style={{ width: `${(fight.bossHp / boss.maxHp) * 100}%` }}
          />
        </div>
        <p className="text-xs text-gray-300">
          Boss HP {fight.bossHp}/{boss.maxHp} · Left spike{' '}
          {Math.max(0, fight.spikeLeftHp)}/30 · Right spike{' '}
          {Math.max(0, fight.spikeRightHp)}/30{' '}
          {coreExposed ? '· CORE EXPOSED — damage 2x!' : ''}
        </p>
        <div className="flex justify-between text-sm text-white">
          <span>
            Your HP {fight.playerHp}/{PLAYER_MAX_HP}
          </span>
          <span>
            Combo x{comboMultiplier} ({fight.hits}{' '}
            {fight.hits === 1 ? 'hit' : 'hits'}) · Score{' '}
            {scoreFor({
              damageDealt: fight.damageDealt,
              bestComboMultiplier: fight.bestCombo,
              timeLeftSec: 0,
              won: false,
            })}
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded bg-stone-700">
          <div
            className="h-full bg-green-500 transition-all duration-200"
            style={{ width: `${(fight.playerHp / PLAYER_MAX_HP) * 100}%` }}
          />
        </div>
        {/* stamina bar — attacks cost stamina, it regens over time */}
        <div className="mt-1 flex items-center gap-2">
          <span className="w-14 shrink-0 text-xs font-bold text-amber-300">
            Stamina
          </span>
          <div className="h-3 flex-1 overflow-hidden rounded bg-stone-700">
            <div
              className={`h-full transition-all duration-200 ${
                staminaExhausted ? 'animate-pulse bg-red-500' : 'bg-amber-400'
              }`}
              style={{ width: `${(fight.stamina / STAMINA_MAX) * 100}%` }}
            />
          </div>
          <span
            className={`shrink-0 text-xs font-bold ${
              staminaExhausted ? 'animate-pulse text-red-400' : 'text-gray-300'
            }`}
          >
            {staminaExhausted
              ? 'EMPTY!'
              : `${Math.floor(fight.stamina)}/${STAMINA_MAX}`}
          </span>
        </div>
        {staminaExhausted && (
          <p className="animate-pulse text-center text-xs font-bold text-red-400">
            OUT OF STAMINA! Attacks deal no damage — wait for the bar to
            recover.
          </p>
        )}
      </div>

      {/* telegraph banner — fixed-height slot above the arena (4 Dec
        2026 playtest: inside the arena it covered the golem's spikes
        whenever the golem stood high up). The slot keeps its height
        when no telegraph is active, so the arena never shifts. */}
      <div className="flex h-8 w-full max-w-2xl shrink-0 items-center justify-center">
        {fight.telegraph && (
          <div className="w-full animate-pulse rounded bg-red-600 px-3 py-2 text-center font-bold text-white">
            {telegraphText(fight.telegraph.kind)}
          </div>
        )}
      </div>

      {/* Arena — 3/2 so the whole fight (bars + arena + buttons) fits
        a phone screen without scrolling (5 Dec 2026 phone playtest:
        4/3 pushed the Dodge button below the fold). Waypoints are
        clamped to y 33..62 for this ratio so the golem never clips.
        v6 compact-block: the wrapper is NOT flex-1 and NOT a size
        container — it is only as tall as the arena, so nothing
        stretches and the buttons sit right below it. The arena
        width is min(100%, (100svh - 320px) * 1.5): the column width,
        or the viewport height minus the fixed chrome (header, bars,
        telegraph, notice, controls, hint, gaps, padding — measured
        ~304px headlessly, 320px reserves a margin) times 1.5, so
        short viewports (desktop modal 470px) shrink the arena
        instead of pushing the buttons off-screen, while tall phone
        viewports leave it at full column width. The
        container-query form (v4) is gone: its container was the
        flex-1 wrapper, which in a tall iframe made 100cqh huge and
        the arena full-width while the buttons still fell off-screen.
        svh is only used as a CAP here (never as a shell height), so
        its unreliability in the iframe is harmless: when it is too
        large the cap does not bind, and when it is small it only
        shrinks the arena, never the buttons. */}
      <div className="flex w-full max-w-2xl items-center justify-center">
        <div
          ref={arenaRef}
          className="relative w-full max-w-full overflow-hidden rounded-2xl border border-stone-700"
          style={{
            aspectRatio: '3 / 2',
            width: 'min(100%, calc((100svh - 320px) * 1.5))',
            background: `radial-gradient(ellipse at 50% 80%, ${colors.main}22, #1c1917 70%)`,
          }}
        >
        {/* Option B painted arena — the old gradient stays underneath
          as fallback if the image fails to load. */}
        {!arenaBgFailed && (
          <img
            src={SPRITE_URLS.arenaBg}
            alt=""
            aria-hidden="true"
            draggable={false}
            onError={() => setArenaBgFailed(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        )}
        {/* rune ring */}
        <div
          className="pointer-events-none absolute rounded-full border-2 opacity-40"
          style={{
            left: '8%',
            right: '8%',
            top: '12%',
            bottom: '18%',
            borderColor: colors.main,
          }}
        />
        {/* Opening countdown overlay — big 3-2-1-FIGHT over the arena.
          pointer-events-none: clicks pass through, and the attack
          handlers themselves refuse input until FIGHT. The key
          re-mounts the number on each step so the pulse restarts. */}
        {countdown !== null && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <span
              key={countdown}
              className="animate-pulse text-7xl font-black text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
            >
              {countdown === 'FIGHT' ? 'FIGHT!' : countdown}
            </span>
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
          <GolemSprite
            elementGlow={colors.glow}
            weapon={boss.weapon}
            spikeLeftBroken={fight.spikeLeftHp <= 0}
            spikeRightBroken={fight.spikeRightHp <= 0}
            coreExposed={coreExposed}
            visualState={visualState}
            // Weapon swing (8 Dec 2026, v13): the golem's held weapon
            // swings when the GOLEM attacks (a boss telegraph starts),
            // not on player clicks — so a golem attack reads
            // differently from a player attack. The player lunge /
            // player sword swing stay on attackAnim. Heavy = a
            // surprise-move telegraph (lightning / fire / shadow).
            swingKey={bossSwing?.id ?? 0}
            swingHeavy={bossSwing?.heavy ?? false}
          />
          {/* hit flash — white radial blink on every landed hit */}
          {hitFlashKey > 0 && (
            <div
              key={hitFlashKey}
              className="golem-hit-flash pointer-events-none absolute inset-0 z-10 rounded-full"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255,255,255,0.55), rgba(255,255,255,0) 70%)',
              }}
            />
          )}
          {/* clickable spike targets */}
          {fight.spikeLeftHp > 0 && (
            <button
              aria-label="Attack left spike"
              className="absolute top-[2%] left-[8%] h-[32%] w-[26%] cursor-pointer rounded-full"
              onClick={(e) => attackSpike(e, 'spike-left')}
            />
          )}
          {fight.spikeRightHp > 0 && (
            <button
              aria-label="Attack right spike"
              className="absolute top-[2%] right-[8%] h-[32%] w-[26%] cursor-pointer rounded-full"
              onClick={(e) => attackSpike(e, 'spike-right')}
            />
          )}
        </div>
        {/* shardlings */}
        {fight.shardlings.map((sh) => (
          <button
            key={sh.id}
            aria-label="Smash shardling"
            className="absolute z-10 h-8 w-8 animate-bounce cursor-pointer"
            style={{
              left: `${sh.x}%`,
              top: `${sh.y}%`,
              transform: 'translate(-50%, -50%)',
            }}
            onClick={(e) => {
              e.stopPropagation();
              // No combat input before FIGHT (opening countdown).
              if (!fightLive) return;
              setFight((prev) => applySmash(prev, sh.id, Date.now()));
            }}
          >
            <svg viewBox="0 0 24 24" className="h-full w-full">
              <polygon
                points="12,1 19,12 12,23 5,12"
                fill={sh.wave ? '#f97316' : '#22d3ee'}
                stroke="#0e7490"
                strokeWidth={1.5}
              />
            </svg>
          </button>
        ))}
        {/* floating damage numbers */}
        {fight.floats.map((f) => (
          <span
            key={f.id}
            className={`pointer-events-none absolute z-20 font-bold ${
              f.tone === 'heal'
                ? 'text-green-400'
                : f.tone === 'info'
                  ? 'text-amber-300'
                  : 'text-yellow-300'
            }`}
            style={{
              left: `${f.x}%`,
              top: `${f.y}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            {f.text}
          </span>
        ))}
        {/* player avatar — hooded fighter; lunges toward the golem on
          every attack, dashes on dodge, bobs while idle */}
        <div className="absolute bottom-1 left-1/2 z-10 -translate-x-1/2">
          <div
            key={attackAnim?.id ?? 0}
            className={
              attackAnim
                ? attackAnim.heavy
                  ? 'player-lunge-heavy'
                  : 'player-lunge'
                : undefined
            }
          >
            <div
              className={`flex flex-col items-center ${
                dodging ? 'player-dodging' : 'player-idle'
              }`}
            >
              <div className="h-16 w-14">
                <PlayerSprite
                  swingKey={attackAnim?.id ?? 0}
                  swinging={attackAnim !== null}
                  heavy={attackAnim?.heavy ?? false}
                />
              </div>
              <span className="text-[10px] font-bold text-white">
                YOU{dodging ? ' · DODGE!' : ''}
              </span>
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* notice */}
      <p className="h-5 shrink-0 text-center text-sm text-amber-200">{fight.notice}</p>

      {/* controls — shrink-0 so the buttons are never compressed off
        the bottom of the screen; py-3.5 gives a 48px touch target. */}
      <div className="flex w-full max-w-2xl shrink-0 gap-2">
        <button
          onClick={heavyAttack}
          disabled={
            !fightLive ||
            fight.now < fight.heavyReadyAt ||
            fight.stamina < STAMINA_COST_HEAVY ||
            fight.status !== 'fighting'
          }
          className="flex-1 cursor-pointer rounded-full bg-amber-600 px-4 py-3.5 font-bold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Heavy Attack (25)
          {heavyCooldownSec > 0 ? ` · ${heavyCooldownSec}s` : ''}
        </button>
        <button
          onClick={() => {
            // No combat input before FIGHT (opening countdown).
            if (!fightLive) return;
            setFight((prev) => applyDodge(prev, Date.now()));
          }}
          disabled={
            !fightLive ||
            fight.now < fight.dodgeReadyAt ||
            fight.status !== 'fighting'
          }
          className="flex-1 cursor-pointer rounded-full bg-sky-600 px-4 py-3.5 font-bold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Dodge
          {dodging
            ? ' · ACTIVE!'
            : dodgeCooldownSec > 0
              ? ` · ${dodgeCooldownSec}s`
              : ''}
        </button>
      </div>
      {/* Hint: hidden on phones — the same instructions are in the
        lobby, and the lines cost ~32px that short screens need for
        the arena + Dodge button. Shown on tablet/desktop. */}
      <p className="hidden max-w-2xl shrink-0 text-center text-xs text-gray-400 sm:block">
        Click the golem = attack (10 dmg, uses 10 stamina) · click the
        crystal spike on its shoulder to break it · click small shardlings
        to smash them (+5 HP) · golden core exposed = body damage{' '}
        {CORE_MULTIPLIER}x! · out of stamina = attacks deal no damage, wait
        for the bar to recover.
      </p>
    </div>
  );
};

const ResultScreen = ({
  init,
  result,
  xp,
  player,
  onReplay,
  fresh,
}: {
  init: InitResponse;
  result: FightResult;
  xp: XpBreakdown | null;
  player: PlayerState;
  onReplay: () => void;
  /** True only when this screen follows a just-finished fight. */
  fresh: boolean;
}) => {
  // Announcer result line (6 Dec 2026): Victory / You Have Fallen play
  // only after the result is confirmed — i.e. on this screen, and only
  // for a fresh result (not when re-entering with a stored result).
  // The golem-defeated line already played when the golem fell, so
  // Victory follows it here, never overlapping (single voice channel).
  const resultVoicePlayedRef = useRef(false);
  useEffect(() => {
    if (!fresh || resultVoicePlayedRef.current) return undefined;
    resultVoicePlayedRef.current = true;
    if (!result.won) {
      playVoice('youHaveFallen');
      return undefined;
    }
    // 8 Dec 2026: the golem-defeated line (VO11, 1.52s) plays when the
    // golem falls, ~21ms before this screen mounts. Victory (VO10)
    // must wait for it to finish — playing it at once aborts VO11 on
    // the shared voice channel, so the line is never heard. 1600ms
    // clears the 1.52s line with margin; on a loss no VO11 precedes
    // it, so You Have Fallen plays immediately above.
    const timer = window.setTimeout(() => playVoice('victory'), 1600);
    return () => window.clearTimeout(timer);
  }, [fresh, result.won]);
  const { boss, leaderboard, tomorrowTeaser } = init;
  // Show the just-submitted score on the board right away: the leaderboard
  // from init is from before the fight, so merge our own entry in (the
  // server refresh in handleEnd replaces it with server truth afterwards).
  const board = insertLeaderboardEntry(leaderboard, {
    username: player.username,
    score: result.score,
    won: result.won,
    timeMs: result.timeMs,
  });
  const share = async () => {
    const text =
      `Daily Golem — ${boss.elementName} Golem (${boss.tierName}): ${result.won ? 'WON' : 'LOST'} — ` +
      `score ${result.score} in ${formatTime(result.timeMs)}. ` +
      `Streak ${player.streak} days, Level ${player.level}. ` +
      `Try beating today's golem!`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Result copied — paste it as a comment under this post!');
    } catch {
      try {
        await showShareSheet({ text, title: 'Daily Golem' });
      } catch {
        showToast('Failed to share — try again.');
      }
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 p-4">
      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <h2 className="text-2xl font-bold text-white">
          {result.won ? 'Golem defeated!' : 'Golem Wins Today'}
        </h2>
        <p className="text-4xl font-bold text-amber-300">{result.score} pts</p>
        <p className="text-sm text-gray-300">
          Time {formatTime(result.timeMs)} · Damage {result.damageDealt} ·
          Spikes broken {result.spikesBroken}/2 · Best combo x
          {result.bestComboMultiplier} · Shardlings smashed{' '}
          {result.shardlingsSmashed}
        </p>
      </div>

      {xp && (
        <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
          <h3 className="mb-1 font-bold text-white">XP +{xp.total}</h3>
          <ul className="text-sm text-gray-300">
            <li>Played today: +{xp.played}</li>
            {xp.win > 0 && <li>Won: +{xp.win}</li>}
            {xp.spikes > 0 && <li>Spikes broken: +{xp.spikes}</li>}
            {xp.combo > 0 && <li>Combo x4: +{xp.combo}</li>}
            {xp.shardlings > 0 && <li>Shardlings: +{xp.shardlings}</li>}
            {xp.streak > 0 && <li>Streak bonus: +{xp.streak}</li>}
          </ul>
          <div className="mt-2 h-2 w-full overflow-hidden rounded bg-stone-700">
            <div
              className="h-full bg-amber-400"
              style={{
                width: `${Math.round((player.xpIntoLevel / player.xpForNextLevel) * 100)}%`,
              }}
            />
          </div>
          <p className="mt-1 text-xs text-gray-400">
            Level {player.level} · {player.xpIntoLevel}/{player.xpForNextLevel}{' '}
            XP · Streak {player.streak} days
          </p>
        </div>
      )}

      <button
        onClick={() => void share()}
        className="w-full max-w-md cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white transition-colors hover:bg-[#c23300]"
      >
        Copy Result to Comments
      </button>
      <p className="max-w-md text-center text-xs text-gray-400">
        Tap to copy your result, then paste it in the comments on this
        post — tap View Comments to jump there.
      </p>
      <button
        onClick={() =>
          void navigateTo(
            `https://www.reddit.com/r/${init.subredditName}/comments/${init.postId}/`
          )
        }
        className="w-full max-w-md cursor-pointer rounded-full bg-white/10 px-6 py-3 font-bold text-white transition-colors hover:bg-white/20"
      >
        View Comments
      </button>
      {init.allowReplay && (
        <button
          onClick={onReplay}
          className="w-full max-w-md cursor-pointer rounded-full bg-amber-600 px-6 py-3 font-bold text-white transition-colors hover:bg-amber-700"
        >
          Play Again (Test Mode)
        </button>
      )}
      <p className="max-w-md text-center text-xs text-gray-400">
        {init.allowReplay
          ? 'TEST MODE — the 1 fight/day lock is temporarily off, so you can play again.'
          : '1 fight per day — your result is locked in. Come back tomorrow for a new boss!'}
      </p>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <p className="text-xs tracking-widest text-gray-400 uppercase">Tomorrow</p>
        <p className="text-lg font-bold text-white">
          {tomorrowTeaser.elementName} Golem ({tomorrowTeaser.tierName})
          rises...
        </p>
        <p className="text-xs text-gray-400">
          Its silhouette is still a mystery — check back tomorrow morning!
        </p>
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Today&apos;s Leaderboard</h3>
        <Leaderboard entries={board} highlight={player.username} />
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">History</h3>
        <HistoryList entries={init.history} />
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
  | {
      name: 'result';
      result: FightResult;
      xp: XpBreakdown | null;
      player: PlayerState;
    };

const GameShell = ({
  init,
  submitResult,
  submitting,
  refresh,
}: {
  init: InitResponse;
  submitResult: (result: FightResult) => Promise<SubmitResultResponse | null>;
  submitting: boolean;
  refresh: () => Promise<void>;
}) => {
  const music = useMusic();
  const stored = init.player.todayResult;
  // TEST-ONLY weapon picker (7 Dec 2026): the picked weapon
  // overrides the date-based boss weapon for the next fight, so the
  // user can test all 12 weapons without changing the PC date.
  // undefined = today's weapon (default), null = bare fists.
  // Gated on init.allowReplay (the server ALLOW_REPLAY_FOR_TESTING
  // flag): with the flag off the picker UI never renders, this stays
  // undefined, and the fight always uses today's boss — no code
  // removal is needed before deploy, just flip the flag.
  const [testWeapon, setTestWeapon] = useState<string | null | undefined>(
    undefined
  );
  // The boss the fight actually uses: today's boss, except the
  // weapon is replaced by the pick when one is set. Tier, element,
  // HP, damage, waypoints and the date key are unchanged — the pick
  // is cosmetic only (which cutout/geometry renders).
  const fightInit =
    testWeapon !== undefined
      ? { ...init, boss: { ...init.boss, weapon: testWeapon } }
      : init;
  // Preload the golem/player/arena sprites as soon as the game loads
  // (lobby) — NOT at fight start. 5 Dec 2026 phone playtest: the
  // preload only ran when the fight mounted, so on a slow connection
  // the old SVG character showed for seconds at game start while the
  // sprite downloaded. Preloading here means the sprites are cached
  // by the time the player taps Fight. Today's weapon full-body
  // sprite is included, so the fight loading gate usually resolves
  // instantly.
  const weaponSprite = golemSpriteForWeapon(init.boss.weapon);
  // A3 prototype: a cutout weapon (Crystal Sword) warms its cutout
  // instead of the full-body weapon render, which the fight no longer
  // uses for it. Revision C: the grip layer is warmed too.
  const weaponCutout = golemCutoutForWeapon(init.boss.weapon);
  const weaponGrip = golemGripForWeapon(init.boss.weapon);
  // Twin Crystal Swords: a second cutout/grip pair (left-hand sword).
  const weaponCutout2 = golemCutout2ForWeapon(init.boss.weapon);
  const weaponGrip2 = golemGrip2ForWeapon(init.boss.weapon);
  // Two-handed weapon (8 Dec 2026, v14: Stone Mace only): the static
  // left-fist grip, warmed too so it cannot pop in a frame late.
  const weaponStaticGrip = golemStaticGripForWeapon(init.boss.weapon);
  // TEST-ONLY picked weapon assets: warmed alongside today's weapon
  // so a picked weapon's cutout is cached before the fight starts.
  // Only when a weapon is picked (a string); bare fists / today's
  // weapon need nothing extra.
  const pickSprite = testWeapon
    ? golemSpriteForWeapon(testWeapon)
    : undefined;
  const pickCutout = testWeapon
    ? golemCutoutForWeapon(testWeapon)
    : undefined;
  const pickGrip = testWeapon ? golemGripForWeapon(testWeapon) : undefined;
  const pickCutout2 = testWeapon
    ? golemCutout2ForWeapon(testWeapon)
    : undefined;
  const pickGrip2 = testWeapon
    ? golemGrip2ForWeapon(testWeapon)
    : undefined;
  const pickStaticGrip = testWeapon
    ? golemStaticGripForWeapon(testWeapon)
    : undefined;
  // Warm the whole audio cache once when the game loads (lobby) —
  // 8 Dec 2026: preloadAudio used to run on every Fight tap, firing
  // 18 simultaneous load() calls that saturated the slow phone
  // connection exactly when the first announcer line needed to
  // buffer, so every VO line was aborted before it sounded. Warming
  // once at mount (guarded by the module-level flag in audio.ts)
  // means the VO files are cached long before the fight starts.
  useEffect(() => {
    preloadAudio();
  }, []);
  useEffect(() => {
    preloadSprites([
      ...GOLEM_SPRITE_URLS,
      // Separate arm layer (11 Dec 2026 pilot): all 4 body + 4 arm
      // layers, so a spike break / core expose mid-fight never
      // flashes while its layer downloads.
      ...GOLEM_ARM_LAYER_URLS,
      // LEFT arm layer (v15): all 4 body + 4 arm layers, same reason.
      ...GOLEM_ARM_LEFT_LAYER_URLS,
      SPRITE_URLS.playerIdle,
      SPRITE_URLS.arenaBg,
      ...(weaponCutout
        ? [
            weaponCutout,
            ...(weaponGrip ? [weaponGrip] : []),
            ...(weaponCutout2 ? [weaponCutout2] : []),
            ...(weaponGrip2 ? [weaponGrip2] : []),
            ...(weaponStaticGrip ? [weaponStaticGrip] : []),
          ]
        : weaponSprite
          ? [weaponSprite]
          : []),
      ...(pickCutout
        ? [
            pickCutout,
            ...(pickGrip ? [pickGrip] : []),
            ...(pickCutout2 ? [pickCutout2] : []),
            ...(pickGrip2 ? [pickGrip2] : []),
            ...(pickStaticGrip ? [pickStaticGrip] : []),
          ]
        : pickSprite
          ? [pickSprite]
          : []),
    ]);
  }, [
    weaponSprite,
    weaponCutout,
    weaponGrip,
    weaponCutout2,
    weaponGrip2,
    weaponStaticGrip,
    pickSprite,
    pickCutout,
    pickGrip,
    pickCutout2,
    pickGrip2,
    pickStaticGrip,
  ]);
  // In testing mode the daily lock is bypassed, so always start at the
  // lobby even when today's result already exists.
  const [screen, setScreen] = useState<Screen>(
    stored && !init.allowReplay
      ? { name: 'result', result: stored, xp: stored.xp, player: init.player }
      : { name: 'lobby' }
  );
  // True only when the result screen follows a just-finished fight
  // (not a stored result on re-entry) — the Victory / You Have Fallen
  // line plays only for a fresh result.
  const [freshResult, setFreshResult] = useState(false);

  const handleEnd = async (result: FightResult) => {
    const res = await submitResult(result);
    // Refresh init so the result screen shows the fresh leaderboard
    // (server truth) instead of the pre-fight one.
    await refresh();
    if (res) {
      setScreen({ name: 'result', result, xp: res.xp, player: res.player });
    } else {
      // Submit failed (offline?) — show the local result so the player
      // still sees their score; they can retry by reopening the post.
      setScreen({ name: 'result', result, xp: null, player: init.player });
      showToast(
        'Failed to save your result — reopen this post to try saving again.'
      );
    }
    setFreshResult(true);
  };

  const startFight = () => {
    music.start();
    // Open with the announcer's "prepare for battle" line. The audio
    // cache is warmed once at lobby mount (see the effect above), not
    // here — warming on every Fight tap saturated the slow connection
    // and starved the voice channel (8 Dec 2026).
    playVoice('prepareBattle');
    setScreen({ name: 'fight' });
  };

  const isFight = screen.name === 'fight';
  return (
    // Fight layout (5 Dec 2026, revised 7 Dec 2026, v6
    // compact-block 7 Dec 2026): the fight must fit one viewport
    // with HP bars on top and Dodge at the bottom. During a fight
    // the shell has NO fixed height — it is exactly as tall as its
    // content (header + compact fight block, ~710px). v4 used h-svh
    // overflow-hidden, but svh inside the Devvit iframe is TALLER
    // than the visible area on the real phone (7 Dec 12:24: arena
    // 493 device px, Dodge blue px = 0), so the shell stretched,
    // the flex-1 arena wrapper stretched with it, and the buttons
    // sat below the fold with the iframe refusing to scroll
    // ("mentok"). min-h-svh failed the same way (v3), and 100dvh
    // failed too (URL-bar-hidden height). Viewport units cannot set
    // the shell height here — only the content can. Lobby/result
    // keep the old scrolling page (min-h-dvh) — they are long
    // screens that are meant to scroll.
    <div
      className={`flex flex-col bg-stone-900 ${
        isFight ? '' : 'min-h-dvh pb-8'
      }`}
    >
      <header className="flex shrink-0 items-center justify-between px-4 py-2 sm:py-3">
        <h1 className="text-xl font-bold text-white">Daily Golem</h1>
        <div className="flex items-center gap-2">
          <AudioControls />
          <button
            onClick={() => music.toggle()}
            className="cursor-pointer rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-white/20"
          >
            Music: {music.muted ? 'OFF' : 'ON'}
          </button>
          {/* Hidden on phones: the same info is in the lobby, and the
            header must stay one compact row on a 360px screen. */}
          <span className="hidden text-xs text-gray-400 sm:inline">
            u/{init.player.username} · Lv {init.player.level} · Streak{' '}
            {init.player.streak} days
          </span>
        </div>
      </header>
      {screen.name === 'lobby' && (
        <LobbyScreen
          init={init}
          onFight={startFight}
          testWeapon={testWeapon}
          onPickWeapon={setTestWeapon}
        />
      )}
      {screen.name === 'fight' && (
        <FightScreen init={fightInit} onEnd={(r) => void handleEnd(r)} />
      )}
      {screen.name === 'result' && (
        <ResultScreen
          init={init}
          result={screen.result}
          xp={screen.xp}
          player={screen.player}
          fresh={freshResult}
          onReplay={() => {
            setFreshResult(false);
            setScreen({ name: 'lobby' });
          }}
        />
      )}
      {submitting && (
        <p className="text-center text-sm text-gray-400">Saving result...</p>
      )}
      {/* Footer hidden during a fight: it cost ~40px of vertical space
        and pushed the Dodge button below the fold on short phones. */}
      {!isFight && (
        <footer className="mt-6 text-center text-[11px] text-gray-500">
          2D port of Crystal Golem (own IP) · Music: AI battle loop (Stable
          Audio)
        </footer>
      )}
    </div>
  );
};

export const App = () => {
  const { init, reload, refresh, submitResult, submitting } = useGame();

  if (init.status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-stone-900">
        <p className="text-lg font-bold text-white">Loading Daily Golem...</p>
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
          Try Again
        </button>
      </div>
    );
  }
  return (
    <GameShell
      init={init.data}
      submitResult={submitResult}
      submitting={submitting}
      refresh={refresh}
    />
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

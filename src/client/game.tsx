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
  GOLEM_SPRITE_URLS,
  SPRITE_URLS,
  golemSpriteForWeapon,
  preloadSprites,
  preloadSpritesAsync,
} from './components/spriteAssets';
import {
  ELEMENT_COLORS,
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
import type { FightState, TelegraphKind } from '../shared/fight';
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
}: {
  init: InitResponse;
  onFight: () => void;
}) => {
  const { boss, player, leaderboard, yesterdayChampion } = init;
  const colors = ELEMENT_COLORS[boss.element];
  return (
    <div className="flex flex-col items-center gap-4 p-4">
      {init.allowReplay && (
        <p className="w-full max-w-md rounded-full bg-amber-500/20 px-3 py-1 text-center text-xs font-bold text-amber-200">
          TEST MODE — you can play as many times as you like today (the 1
          fight/day lock is temporarily off)
        </p>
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
  const [attackAnim, setAttackAnim] = useState<{
    id: number;
    heavy: boolean;
  } | null>(null);
  const [hitFlashKey, setHitFlashKey] = useState(0);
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
  const golemSprite =
    golemSpriteForWeapon(boss.weapon) ?? SPRITE_URLS.golemIntact;

  useEffect(() => {
    let cancelled = false;
    preloadSprites(GOLEM_SPRITE_URLS);
    preloadSpritesAsync([
      golemSprite,
      SPRITE_URLS.playerIdle,
      SPRITE_URLS.arenaBg,
    ])
      .then(() => {
        if (cancelled) return;
        // Restart the clock now that the arena is actually visible —
        // the loading time must not eat into the 5-minute fight.
        setFight(initialFight(boss, waypoints, Date.now()));
        setAssetsReady(true);
      })
      // preloadSpritesAsync never rejects (it resolves on error too),
      // but the promise must still have a rejection handler.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [golemSprite, boss, waypoints]);

  useEffect(() => {
    if (!assetsReady) return;
    const id = setInterval(() => {
      const now = Date.now();
      setFight((prev) => stepFight(prev, now, boss, waypoints));
    }, 100);
    return () => clearInterval(id);
  }, [assetsReady, boss, waypoints]);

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
  // dodge/smash. One-time announcer lines (golem-awakens, core-exposed,
  // finish-it) are deduped here so repeated state updates can never
  // replay them.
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
  const timeLeftMs = Math.max(
    0,
    FIGHT_DURATION_MS - (fight.now - fight.startedAt)
  );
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
    // Mobile fight layout (5 Dec 2026): this column fills the shell's
    // remaining height (flex-1 min-h-0) and never scrolls
    // (overflow-hidden). Top = health bars, center = arena (flex-1, so
    // it scales to the available height), bottom = notice + controls.
    // The bottom padding clears the Android gesture bar / iPhone home
    // indicator via the safe-area inset. Desktop/tablet keep working:
    // the same column just has more room, and the arena stays 3/2.
    <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-hidden px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:gap-2">
      {/* Boss + player bars — shrink-0 so they are never compressed */}
      <div className="w-full max-w-md shrink-0 space-y-0.5">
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
      <div className="flex h-8 w-full max-w-md shrink-0 items-center justify-center">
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
        The wrapper is flex-1 min-h-0, so the arena scales to the
        available height: it stays 3/2 when there is room, and
        max-h-full clamps it (never taller than the space) on very
        short screens instead of pushing the controls off-screen. */}
      <div className="flex min-h-0 w-full max-w-md flex-1 items-center justify-center">
        <div
          ref={arenaRef}
          className="relative max-h-full overflow-hidden rounded-2xl border border-stone-700"
          style={{
            aspectRatio: '3 / 2',
            width: '100%',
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
      <div className="flex w-full max-w-md shrink-0 gap-2">
        <button
          onClick={heavyAttack}
          disabled={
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
          onClick={() => setFight((prev) => applyDodge(prev, Date.now()))}
          disabled={
            fight.now < fight.dodgeReadyAt || fight.status !== 'fighting'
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
      <p className="hidden max-w-md shrink-0 text-center text-xs text-gray-400 sm:block">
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
    if (fresh && !resultVoicePlayedRef.current) {
      resultVoicePlayedRef.current = true;
      playVoice(result.won ? 'victory' : 'youHaveFallen');
    }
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
  // Preload the golem/player/arena sprites as soon as the game loads
  // (lobby) — NOT at fight start. 5 Dec 2026 phone playtest: the
  // preload only ran when the fight mounted, so on a slow connection
  // the old SVG character showed for seconds at game start while the
  // sprite downloaded. Preloading here means the sprites are cached
  // by the time the player taps Fight. Today's weapon full-body
  // sprite is included, so the fight loading gate usually resolves
  // instantly.
  const weaponSprite = golemSpriteForWeapon(init.boss.weapon);
  useEffect(() => {
    preloadSprites([
      ...GOLEM_SPRITE_URLS,
      SPRITE_URLS.playerIdle,
      SPRITE_URLS.arenaBg,
      ...(weaponSprite ? [weaponSprite] : []),
    ]);
  }, [weaponSprite]);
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
    // Warm the whole audio cache so the first sounds have no load
    // delay, and open with the announcer's "prepare for battle" line.
    preloadAudio();
    playVoice('prepareBattle');
    setScreen({ name: 'fight' });
  };

  const isFight = screen.name === 'fight';
  return (
    // Fight layout (5 Dec 2026): the whole fight must fit ONE mobile
    // viewport with no scrolling — HP bars on top, Dodge at the bottom.
    // During a fight the shell is exactly 100dvh (dynamic viewport, so
    // it matches the visible area under the mobile browser chrome) with
    // overflow hidden; the FightScreen fills the remaining height and
    // the arena flexes inside it. Lobby/result keep the old scrolling
    // page (min-h-dvh) — they are long screens that are meant to scroll.
    <div
      className={`flex flex-col bg-stone-900 ${
        isFight ? 'h-dvh overflow-hidden overscroll-none' : 'min-h-dvh pb-8'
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
        <LobbyScreen init={init} onFight={startFight} />
      )}
      {screen.name === 'fight' && (
        <FightScreen init={init} onEnd={(r) => void handleEnd(r)} />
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
          2D port of Crystal Golem (own IP) · Original music: &quot;Five
          Armies&quot; by Kevin MacLeod (CC-BY 4.0)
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

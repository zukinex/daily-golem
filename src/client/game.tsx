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
import { useMusic } from './hooks/useMusic';
import { GolemSprite } from './components/GolemSprite';
import type { GolemVisualState } from './components/GolemSvg';
import { PlayerSprite } from './components/PlayerSprite';
import {
  GOLEM_SPRITE_URLS,
  SPRITE_URLS,
  preloadSprites,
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

const MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/** "2026-12-03" -> "3 Des 2026" (falls back to the raw key if unparsable). */
const formatDateKey = (dateKey: string): string => {
  const parts = dateKey.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d) return dateKey;
  return `${d} ${MONTHS_ID[(m - 1) % 12] ?? ''} ${y}`;
};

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

const HistoryList = ({ entries }: { entries: FightHistoryEntry[] }) => {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-gray-400">
        Belum ada riwayat — fight pertamamu akan muncul di sini.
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
            {formatDateKey(e.dateKey)} · Golem {e.elementName} ({e.tierName}){' '}
            {e.won ? '· MENANG' : '· kalah'}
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
        Belum ada yang melawan golem hari ini. Jadilah yang pertama!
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
          MODE TES — bisa main berkali-kali hari ini (kunci 1 fight/hari
          dimatikan sementara)
        </p>
      )}
      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <p className="text-xs tracking-widest text-amber-300 uppercase">
          Boss Hari Ini
        </p>
        <h2 className="text-2xl font-bold text-white">
          Golem {boss.elementName} <span style={{ color: colors.main }}>●</span>
        </h2>
        <p className="text-sm text-gray-300">
          {boss.tierName} · HP {boss.maxHp} · Senjata:{' '}
          {boss.weapon ?? 'Tinju Kosong'}
        </p>
        <p className="mt-1 text-xs text-gray-400">
          Set senjata #{boss.setNumber} dari 10 · berubah tiap 3 hari
        </p>
        {yesterdayChampion && (
          <p className="mt-2 rounded bg-white/5 px-2 py-1 text-sm text-amber-200">
            Juara kemarin: u/{yesterdayChampion.username} —{' '}
            {yesterdayChampion.score} pts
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
            style={{
              width: `${Math.round((player.xpIntoLevel / player.xpForNextLevel) * 100)}%`,
            }}
          />
        </div>
        <p className="mt-1 text-xs text-gray-400">
          {player.totalXp} XP total · {player.xpIntoLevel}/
          {player.xpForNextLevel} XP ke level {player.level + 1}
        </p>
        {player.cosmetics.length > 0 && (
          <p className="mt-2 text-xs text-gray-300">
            Kosmetik terbuka: {player.cosmetics.join(', ')}
          </p>
        )}
      </div>

      <button
        onClick={onFight}
        className="w-full max-w-md cursor-pointer rounded-full bg-[#d93900] px-6 py-3 text-lg font-bold text-white transition-colors hover:bg-[#c23300]"
      >
        Lawan Golem Hari Ini
      </button>
      <p className="max-w-md text-center text-xs text-gray-400">
        1 fight per hari · klik golem untuk menyerang (pakai stamina) ·
        pecahkan 2 spike untuk membuka core emas · 5 menit · dodge untuk
        menghindar
      </p>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Leaderboard Hari Ini</h3>
        <Leaderboard entries={leaderboard} highlight={player.username} />
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Riwayat</h3>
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
  // Attack animation: incremented on every attack attempt — drives the
  // player lunge, the sword swing + slash trail, and the golem hit flash.
  // (The old build had no visible swing at all; the user reported it.)
  const [attackAnim, setAttackAnim] = useState<{
    id: number;
    heavy: boolean;
  } | null>(null);
  const [hitFlashKey, setHitFlashKey] = useState(0);
  // Option B sprites: lazy-load at fight start (never in the lobby /
  // splash). The SVG fallback shows until each image is ready, and the
  // fight never waits on them.
  const [arenaBgFailed, setArenaBgFailed] = useState(false);
  useEffect(() => {
    preloadSprites([
      ...GOLEM_SPRITE_URLS,
      SPRITE_URLS.playerIdle,
      SPRITE_URLS.arenaBg,
    ]);
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setFight((prev) => stepFight(prev, now, boss, waypoints));
    }, 100);
    return () => clearInterval(id);
  }, [boss, waypoints]);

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
          Boss HP {fight.bossHp}/{boss.maxHp} · Spike kiri{' '}
          {Math.max(0, fight.spikeLeftHp)}/30 · Spike kanan{' '}
          {Math.max(0, fight.spikeRightHp)}/30{' '}
          {coreExposed ? '· CORE TERBUKA — damage 2x!' : ''}
        </p>
        <div className="flex justify-between text-sm text-white">
          <span>
            HP kamu {fight.playerHp}/{PLAYER_MAX_HP}
          </span>
          <span>
            Combo x{comboMultiplier} ({fight.hits} hit) · Skor{' '}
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
              ? 'HABIS!'
              : `${Math.floor(fight.stamina)}/${STAMINA_MAX}`}
          </span>
        </div>
        {staminaExhausted && (
          <p className="animate-pulse text-center text-xs font-bold text-red-400">
            KEHABISAN STAMINA! Serangan tidak kena damage — tunggu bar pulih.
          </p>
        )}
      </div>

      {/* telegraph banner — fixed-height slot above the arena (4 Dec
        2026 playtest: inside the arena it covered the golem's spikes
        whenever the golem stood high up). The slot keeps its height
        when no telegraph is active, so the arena never shifts. */}
      <div className="mt-2 flex h-10 items-center justify-center">
        {fight.telegraph && (
          <div className="w-full animate-pulse rounded bg-red-600 px-3 py-2 text-center font-bold text-white">
            {telegraphText(fight.telegraph.kind)}
          </div>
        )}
      </div>

      {/* Arena */}
      <div
        ref={arenaRef}
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-stone-700"
        style={{
          aspectRatio: '4 / 3',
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
              aria-label="Serang spike kiri"
              className="absolute top-[2%] left-[8%] h-[32%] w-[26%] cursor-pointer rounded-full"
              onClick={(e) => attackSpike(e, 'spike-left')}
            />
          )}
          {fight.spikeRightHp > 0 && (
            <button
              aria-label="Serang spike kanan"
              className="absolute top-[2%] right-[8%] h-[32%] w-[26%] cursor-pointer rounded-full"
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
                KAMU{dodging ? ' · DODGE!' : ''}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* notice */}
      <p className="h-5 text-center text-sm text-amber-200">{fight.notice}</p>

      {/* controls */}
      <div className="flex w-full max-w-md gap-2">
        <button
          onClick={heavyAttack}
          disabled={
            fight.now < fight.heavyReadyAt ||
            fight.stamina < STAMINA_COST_HEAVY ||
            fight.status !== 'fighting'
          }
          className="flex-1 cursor-pointer rounded-full bg-amber-600 px-4 py-3 font-bold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Serangan Berat (25)
          {heavyCooldownSec > 0 ? ` · ${heavyCooldownSec}d` : ''}
        </button>
        <button
          onClick={() => setFight((prev) => applyDodge(prev, Date.now()))}
          disabled={
            fight.now < fight.dodgeReadyAt || fight.status !== 'fighting'
          }
          className="flex-1 cursor-pointer rounded-full bg-sky-600 px-4 py-3 font-bold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Dodge
          {dodging
            ? ' · AKTIF!'
            : dodgeCooldownSec > 0
              ? ` · ${dodgeCooldownSec}d`
              : ''}
        </button>
      </div>
      <p className="max-w-md text-center text-xs text-gray-400">
        Klik golem = serang (10 dmg, pakai 10 stamina) · klik spike kristal di
        bahu untuk memecahkannya · klik shardling kecil untuk menghancurkannya
        (+5 HP) · core emas terbuka = damage badan {CORE_MULTIPLIER}x! ·
        stamina habis = serangan tidak kena damage, tunggu bar pulih.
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
}: {
  init: InitResponse;
  result: FightResult;
  xp: XpBreakdown | null;
  player: PlayerState;
  onReplay: () => void;
}) => {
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
        <h2 className="text-2xl font-bold text-white">
          {result.won ? 'Golem Kalah!' : 'Golem Menang Hari Ini'}
        </h2>
        <p className="text-4xl font-bold text-amber-300">{result.score} pts</p>
        <p className="text-sm text-gray-300">
          Waktu {formatTime(result.timeMs)} · Damage {result.damageDealt} ·
          Spike pecah {result.spikesBroken}/2 · Combo terbaik x
          {result.bestComboMultiplier} · Shardling dihancurkan{' '}
          {result.shardlingsSmashed}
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
              style={{
                width: `${Math.round((player.xpIntoLevel / player.xpForNextLevel) * 100)}%`,
              }}
            />
          </div>
          <p className="mt-1 text-xs text-gray-400">
            Level {player.level} · {player.xpIntoLevel}/{player.xpForNextLevel}{' '}
            XP · Streak {player.streak} hari
          </p>
        </div>
      )}

      <button
        onClick={() => void share()}
        className="w-full max-w-md cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white transition-colors hover:bg-[#c23300]"
      >
        Bagikan Hasil ke Komentar
      </button>
      {init.allowReplay && (
        <button
          onClick={onReplay}
          className="w-full max-w-md cursor-pointer rounded-full bg-amber-600 px-6 py-3 font-bold text-white transition-colors hover:bg-amber-700"
        >
          Main Lagi (Mode Tes)
        </button>
      )}
      <p className="max-w-md text-center text-xs text-gray-400">
        {init.allowReplay
          ? 'MODE TES — kunci 1 fight/hari dimatikan sementara, jadi bisa main lagi.'
          : '1 fight per hari — hasilmu sudah terkunci. Balik besok untuk boss baru!'}
      </p>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 text-center shadow-lg">
        <p className="text-xs tracking-widest text-gray-400 uppercase">Besok</p>
        <p className="text-lg font-bold text-white">
          Golem {tomorrowTeaser.elementName} ({tomorrowTeaser.tierName})
          bangkit...
        </p>
        <p className="text-xs text-gray-400">
          Siluetnya masih misteri — cek besok pagi!
        </p>
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Leaderboard Hari Ini</h3>
        <Leaderboard entries={board} highlight={player.username} />
      </div>

      <div className="w-full max-w-md rounded-2xl bg-stone-800 p-4 shadow-lg">
        <h3 className="mb-2 font-bold text-white">Riwayat</h3>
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
  // In testing mode the daily lock is bypassed, so always start at the
  // lobby even when today's result already exists.
  const [screen, setScreen] = useState<Screen>(
    stored && !init.allowReplay
      ? { name: 'result', result: stored, xp: stored.xp, player: init.player }
      : { name: 'lobby' }
  );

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
        'Gagal menyimpan hasil — buka lagi post ini untuk coba simpan ulang.'
      );
    }
  };

  const startFight = () => {
    music.start();
    setScreen({ name: 'fight' });
  };

  return (
    <div className="min-h-screen bg-stone-900 pb-8">
      <header className="flex items-center justify-between px-4 py-3">
        <h1 className="text-xl font-bold text-white">Daily Golem</h1>
        <div className="flex items-center gap-2">
          <button
            onClick={() => music.toggle()}
            className="cursor-pointer rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-white/20"
          >
            Musik: {music.muted ? 'OFF' : 'ON'}
          </button>
          <span className="text-xs text-gray-400">
            u/{init.player.username} · Lv {init.player.level} · Streak{' '}
            {init.player.streak} hari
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
          onReplay={() => setScreen({ name: 'lobby' })}
        />
      )}
      {submitting && (
        <p className="text-center text-sm text-gray-400">Menyimpan hasil...</p>
      )}
      <footer className="mt-6 text-center text-[11px] text-gray-500">
        Port 2D dari Crystal Golem (IP sendiri) · Musik asli: &quot;Five
        Armies&quot; oleh Kevin MacLeod (CC-BY 4.0)
      </footer>
    </div>
  );
};

export const App = () => {
  const { init, reload, refresh, submitResult, submitting } = useGame();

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

// Daily Golem — server API (Hono + Devvit Redis).
//
// Endpoints:
// - GET  /api/init         today's boss, player state, leaderboard,
//                          yesterday's champion, tomorrow's teaser.
// - POST /api/result       submit one day's fight result (once per day
//                          per user; the server recomputes score + XP
//                          from the raw stats so the client can't just
//                          invent a score).
//
// Redis keys (app-scoped by Devvit):
// - dg:played:{username}:{dateKey}  JSON {FightResult + xp} (3-day TTL)
// - dg:lastPlayed:{username}        last dateKey the user fought
// - dg:streak:{username}            current streak (days)
// - dg:xp:{username}                lifetime total XP
// - dg:lb:{dateKey}                 sorted set username -> score
// - dg:lbmeta:{dateKey}:{username}  JSON {won, timeMs} for the board (3-day TTL)
//
// One fight per player per day: a second submit for the same date is
// rejected and the stored result is returned instead.

import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import {
  dateKeyFor,
  getBossForDate,
  getTomorrowTeaser,
  levelForTotalXp,
  scoreFor,
  unlockedCosmetics,
  xpForResult,
} from '../../shared/daily';
import type { XpBreakdown } from '../../shared/daily';
import type { FightResult } from '../../shared/api';
import { FIGHT_DURATION_MS } from '../../shared/fight';
import type {
  ErrorResponse,
  InitResponse,
  LeaderboardEntry,
  PlayerState,
  SubmitResultResponse,
} from '../../shared/api';

export const api = new Hono();

const DAY_MS = 86_400_000;
const DAILY_TTL_MS = 3 * DAY_MS;

const playedKey = (username: string, dateKey: string): string =>
  `dg:played:${username}:${dateKey}`;
const lastPlayedKey = (username: string): string => `dg:lastPlayed:${username}`;
const streakKey = (username: string): string => `dg:streak:${username}`;
const xpKey = (username: string): string => `dg:xp:${username}`;
const lbKey = (dateKey: string): string => `dg:lb:${dateKey}`;
const lbMetaKey = (dateKey: string, username: string): string =>
  `dg:lbmeta:${dateKey}:${username}`;

const yesterdayKey = (dateKey: string): string => {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return dateKeyFor(d);
};

const clampInt = (value: unknown, min: number, max: number): number => {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.min(max, Math.max(min, n));
};

type StoredResult = FightResult & { xp: XpBreakdown };

const readPlayerState = async (username: string, dateKey: string): Promise<PlayerState> => {
  const [streakRaw, xpRaw, todayRaw] = await Promise.all([
    redis.get(streakKey(username)),
    redis.get(xpKey(username)),
    redis.get(playedKey(username, dateKey)),
  ]);
  const streak = streakRaw ? parseInt(streakRaw, 10) || 0 : 0;
  const totalXp = xpRaw ? parseInt(xpRaw, 10) || 0 : 0;
  const level = levelForTotalXp(totalXp);
  const todayResult = todayRaw ? (JSON.parse(todayRaw) as StoredResult) : null;
  return {
    username,
    streak,
    totalXp,
    level: level.level,
    xpIntoLevel: level.xpIntoLevel,
    xpForNextLevel: level.xpForNextLevel,
    cosmetics: unlockedCosmetics(level.level, streak).map((c) => c.id),
    todayResult,
  };
};

const readLeaderboard = async (dateKey: string): Promise<LeaderboardEntry[]> => {
  const rows = await redis.zRange(lbKey(dateKey), 0, 9, { reverse: true, by: 'rank' });
  const entries: LeaderboardEntry[] = [];
  for (const row of rows) {
    const metaRaw = await redis.get(lbMetaKey(dateKey, row.member));
    const meta = metaRaw
      ? (JSON.parse(metaRaw) as { won: boolean; timeMs: number })
      : { won: false, timeMs: FIGHT_DURATION_MS };
    entries.push({ username: row.member, score: row.score, won: meta.won, timeMs: meta.timeMs });
  }
  return entries;
};

api.get('/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }
  try {
    const dateKey = dateKeyFor(new Date());
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const boss = getBossForDate(dateKey);
    const [player, leaderboard, yesterdayBoard] = await Promise.all([
      readPlayerState(username, dateKey),
      readLeaderboard(dateKey),
      readLeaderboard(yesterdayKey(dateKey)),
    ]);
    const yesterdayChampion = yesterdayBoard[0] ?? null;
    return c.json<InitResponse>({
      type: 'init',
      postId,
      dateKey,
      boss,
      player,
      leaderboard,
      yesterdayChampion,
      tomorrowTeaser: getTomorrowTeaser(dateKey),
    });
  } catch (error) {
    console.error('Daily Golem init error:', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Failed to load Daily Golem' }, 500);
  }
});

type SubmitBody = {
  won?: unknown;
  timeMs?: unknown;
  damageDealt?: unknown;
  spikesBroken?: unknown;
  bestComboMultiplier?: unknown;
  shardlingsSmashed?: unknown;
};

api.post('/result', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }
  try {
    const dateKey = dateKeyFor(new Date());
    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const boss = getBossForDate(dateKey);

    // Already played today? Return the stored result, don't overwrite.
    const existingRaw = await redis.get(playedKey(username, dateKey));
    if (existingRaw) {
      const player = await readPlayerState(username, dateKey);
      return c.json<SubmitResultResponse>({
        type: 'submit-result',
        accepted: false,
        message: 'Kamu sudah melawan golem hari ini. Balik lagi besok!',
        xp: null,
        player,
      });
    }

    const body = (await c.req.json()) as SubmitBody;
    const won = body.won === true;
    const timeMs = clampInt(body.timeMs, 0, FIGHT_DURATION_MS);
    const damageDealt = clampInt(body.damageDealt, 0, 10_000);
    const spikesBroken = clampInt(body.spikesBroken, 0, 2);
    const bestComboMultiplier = clampInt(body.bestComboMultiplier, 1, 4);
    const shardlingsSmashed = clampInt(body.shardlingsSmashed, 0, 50);

    // Sanity: a win requires dealing at least the boss's full HP in damage.
    if (won && damageDealt < boss.maxHp) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Hasil tidak valid: damage kurang dari HP boss.' },
        400
      );
    }

    // Streak: +1 if the player fought yesterday, else restart at 1.
    const [lastPlayedRaw, streakRaw, xpRaw] = await Promise.all([
      redis.get(lastPlayedKey(username)),
      redis.get(streakKey(username)),
      redis.get(xpKey(username)),
    ]);
    const prevStreak = streakRaw ? parseInt(streakRaw, 10) || 0 : 0;
    const streakAfter = lastPlayedRaw === yesterdayKey(dateKey) ? prevStreak + 1 : 1;

    const timeLeftSec = won ? Math.max(0, Math.floor((FIGHT_DURATION_MS - timeMs) / 1000)) : 0;
    const score = scoreFor({ damageDealt, bestComboMultiplier, timeLeftSec, won });
    const xp = xpForResult({ won, spikesBroken, bestComboMultiplier, shardlingsSmashed, streakAfter });
    const totalXp = (xpRaw ? parseInt(xpRaw, 10) || 0 : 0) + xp.total;

    const result: StoredResult = {
      won,
      score,
      timeMs,
      damageDealt,
      spikesBroken,
      bestComboMultiplier,
      shardlingsSmashed,
      xp,
    };
    const expiry = new Date(Date.now() + DAILY_TTL_MS);
    await Promise.all([
      redis.set(playedKey(username, dateKey), JSON.stringify(result), { expiration: expiry }),
      redis.set(lastPlayedKey(username), dateKey),
      redis.set(streakKey(username), String(streakAfter)),
      redis.set(xpKey(username), String(totalXp)),
      redis.zAdd(lbKey(dateKey), { member: username, score }),
      redis.set(
        lbMetaKey(dateKey, username),
        JSON.stringify({ won, timeMs }),
        { expiration: expiry }
      ),
    ]);

    const player = await readPlayerState(username, dateKey);
    return c.json<SubmitResultResponse>({
      type: 'submit-result',
      accepted: true,
      xp,
      player,
    });
  } catch (error) {
    console.error('Daily Golem submit error:', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Gagal menyimpan hasil' }, 500);
  }
});

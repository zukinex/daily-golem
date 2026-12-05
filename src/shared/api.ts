// Daily Golem — API contract between the Devvit client and server.
// Types only; the server implements them in src/server/routes/api.ts.

import type { BossSpec } from './daily';
import type { FightHistoryEntry, XpBreakdown } from './daily';

export type LeaderboardEntry = {
  username: string;
  score: number;
  won: boolean;
  /** Fight duration in ms (lower is faster). */
  timeMs: number;
};

export type FightResult = {
  won: boolean;
  score: number;
  timeMs: number;
  damageDealt: number;
  spikesBroken: number;
  bestComboMultiplier: number;
  shardlingsSmashed: number;
};

export type PlayerState = {
  username: string;
  streak: number;
  totalXp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  /** Cosmetic ids the player has unlocked. */
  cosmetics: string[];
  /** Today's result if the player already fought, null otherwise. */
  todayResult: (FightResult & { xp: XpBreakdown }) | null;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  /** Subreddit the post lives in — the client builds the comments URL from it. */
  subredditName: string;
  /** UTC date key `YYYY-MM-DD` for today. */
  dateKey: string;
  boss: BossSpec;
  player: PlayerState;
  /** Top 10 of today's leaderboard, best score first. */
  leaderboard: LeaderboardEntry[];
  /** Yesterday's fastest winner, shown on today's boss screen. */
  yesterdayChampion: LeaderboardEntry | null;
  /** Fight history, newest first (max 30). */
  history: FightHistoryEntry[];
  /** TEMPORARY testing bypass (server flag): when true, the once-per-day
      lock is skipped so the user can replay to test fixes. False in production. */
  allowReplay: boolean;
  /** Tomorrow's boss teaser (element + tier only). */
  tomorrowTeaser: { element: string; elementName: string; tierName: string };
};

export type SubmitResultResponse = {
  type: 'submit-result';
  accepted: boolean;
  /** Human-readable reason when rejected (e.g. already played today). */
  message?: string;
  xp: XpBreakdown | null;
  player: PlayerState;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};

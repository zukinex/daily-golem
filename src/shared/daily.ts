// Daily Golem — pure, deterministic daily-boss logic.
// Shared between client and server. No imports from @devvit or DOM —
// safe to run anywhere, and covered by unit tests in daily.test.ts.
//
// Design (from PLAN.md §1):
// - One boss per day, the SAME for every player worldwide, seeded from the
//   UTC date. Epoch day 0 = 2026-12-01 (the day the concept was locked).
// - Difficulty rotates every 3 days: easy -> medium -> hard, repeating.
//   tier = dayNumber % 3, weapon set = floor(dayNumber / 3) % 10.
//   10 weapon sets = 30 days without a repeated weapon.
// - HP bands (retuned 3 Dec 2026 after the playtest: hard 361 HP died in
//   21s to pure clicks, so HP x6 — fights should last ~2 min for a casual
//   clicker, and the 50% minion wave gets time to matter): easy ~1500,
//   medium ~1800, hard ~2100 (exact number + element jittered by the date
//   seed, so no two same-tier days are identical).
// - Movement waypoints are also seeded from the date: the golem's
//   "random-looking" movement is the same pattern for everyone that day.
// - Light XP is cosmetic ONLY (never adds damage/HP). Level curve:
//   going from level L to L+1 costs 100 + 50 * (L - 1) XP.

export type Tier = 'easy' | 'medium' | 'hard';
export type Element = 'fire' | 'ice' | 'lightning' | 'earth' | 'crystal';

export const EPOCH_DATE = '2026-12-01';

/** UTC date key `YYYY-MM-DD` for a Date (all players share one day). */
export const dateKeyFor = (d: Date): string => d.toISOString().slice(0, 10);

/** Days since the epoch (day 0 = 2026-12-01). Negative before the epoch. */
export const dayNumberFor = (dateKey: string): number => {
  const epoch = Date.parse(`${EPOCH_DATE}T00:00:00Z`);
  const day = Date.parse(`${dateKey}T00:00:00Z`);
  return Math.floor((day - epoch) / 86_400_000);
};

const TIER_ORDER: Tier[] = ['easy', 'medium', 'hard'];

/** tier = dayNumber mod 3 (0 = easy, 1 = medium, 2 = hard). */
export const tierForDay = (dayNumber: number): Tier =>
  TIER_ORDER[((dayNumber % 3) + 3) % 3] ?? 'easy';

/** Weapon-set index 0..9 = floor(dayNumber / 3) mod 10. */
export const setIndexForDay = (dayNumber: number): number =>
  ((Math.floor(dayNumber / 3) % 10) + 10) % 10;

export type WeaponSet = {
  /** Weapon the golem carries on a medium day. */
  medium: string;
  /** Weapon the golem carries on a hard day. */
  hard: string;
};

/**
 * Full-body golem sprite file for each of the 12 new weapon designs
 * (5 Dec 2026 redesign series). Each file is the complete golem holding
 * that weapon, so it replaces the base golem sprite (and the SVG weapon
 * overlay) while the golem is intact. Files live in public/sprites/ and
 * are copied verbatim to dist/client/ — see spriteAssets.ts.
 * Every name used in WEAPON_SETS must have an entry here.
 */
export const WEAPON_SPRITE_FILES: Record<string, string> = {
  'Crystal Hammer': 'golem-weapon-crystal-hammer.webp',
  'Twin Crystal Swords': 'golem-weapon-twin-crystal-swords.webp',
  'Crystal Sword': 'golem-weapon-crystal-sword.webp',
  'Crystal Spear': 'golem-weapon-crystal-spear.webp',
  'Crystal Trident': 'golem-weapon-crystal-trident.webp',
  'Crystal Scythe': 'golem-weapon-crystal-scythe.webp',
  'Spiked Chain': 'golem-weapon-spiked-chain.webp',
  'Thorn Whip': 'golem-weapon-thorn-whip.webp',
  'Spiked Shield': 'golem-weapon-spiked-shield.webp',
  'Crystal Bow': 'golem-weapon-crystal-bow.webp',
  'Stone Mace': 'golem-weapon-stone-mace.webp',
  'Crystal Axe': 'golem-weapon-crystal-axe.webp',
};

/**
 * 10 weapon sets (English names, shown in-game).
 * Rotation 1 (days 1-15) was set by the user; rotation 2 (days 16-30)
 * was invented by Muse at the user's request (2 Dec 2026) so players
 * don't get bored. Easy tier always fights bare-fisted (no weapon).
 * 5 Dec 2026: every slot now uses one of the 12 new weapon designs —
 * the old names with no redesign (Stone Axe, Lava Club, Stone Staff,
 * Ice Hammer, Fire Sword, Lava Axe, Chain Mace, Lightning Spear, Saw
 * Sword) were replaced, so no outdated weapon reference remains in
 * the active gameplay configuration.
 */
export const WEAPON_SETS: WeaponSet[] = [
  { medium: 'Stone Mace', hard: 'Crystal Hammer' },
  { medium: 'Crystal Axe', hard: 'Crystal Sword' },
  { medium: 'Spiked Chain', hard: 'Crystal Spear' },
  { medium: 'Thorn Whip', hard: 'Crystal Trident' },
  { medium: 'Spiked Shield', hard: 'Crystal Scythe' },
  { medium: 'Crystal Bow', hard: 'Twin Crystal Swords' },
  { medium: 'Stone Mace', hard: 'Crystal Spear' },
  { medium: 'Crystal Axe', hard: 'Crystal Trident' },
  { medium: 'Spiked Chain', hard: 'Crystal Scythe' },
  { medium: 'Thorn Whip', hard: 'Twin Crystal Swords' },
];

/** Weapon the golem carries for a tier/set, or null on easy (bare fists). */
export const weaponFor = (tier: Tier, setIndex: number): string | null => {
  if (tier === 'easy') return null;
  const safeIndex =
    ((setIndex % WEAPON_SETS.length) + WEAPON_SETS.length) % WEAPON_SETS.length;
  const set = WEAPON_SETS[safeIndex] ?? {
    medium: 'Stone Mace',
    hard: 'Crystal Hammer',
  };
  return tier === 'medium' ? set.medium : set.hard;
};

export const TIER_NAMES: Record<Tier, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

export const ELEMENT_NAMES: Record<Element, string> = {
  fire: 'Fire',
  ice: 'Ice',
  lightning: 'Lightning',
  earth: 'Earth',
  crystal: 'Crystal',
};

/** Element accent colours used by the SVG golem + arena (hex). */
export const ELEMENT_COLORS: Record<Element, { main: string; glow: string }> = {
  fire: { main: '#f97316', glow: '#fbbf24' },
  ice: { main: '#38bdf8', glow: '#bae6fd' },
  lightning: { main: '#facc15', glow: '#fef08a' },
  earth: { main: '#a16207', glow: '#d97706' },
  crystal: { main: '#22d3ee', glow: '#a5f3fc' },
};

/** mulberry32 — tiny deterministic PRNG. */
export const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** FNV-1a hash of a string -> uint32 (seed source). */
export const hashString = (value: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

export type BossSpec = {
  dateKey: string;
  dayNumber: number;
  tier: Tier;
  tierName: string;
  /** 0-based set index (0..9); displayed as setNumber = index + 1. */
  setIndex: number;
  setNumber: number;
  element: Element;
  elementName: string;
  maxHp: number;
  /** Damage of one boss slam if the player fails to dodge. */
  bossDamage: number;
  weapon: string | null;
};

/** Full boss spec for a date — deterministic, same for every player. */
export const getBossForDate = (dateKey: string): BossSpec => {
  const dayNumber = dayNumberFor(dateKey);
  const tier = tierForDay(dayNumber);
  const setIndex = setIndexForDay(dayNumber);
  const rng = mulberry32(hashString(`boss:${dateKey}`));
  const elements: Element[] = ['fire', 'ice', 'lightning', 'earth', 'crystal'];
  const element = elements[Math.floor(rng() * elements.length)] ?? 'crystal';
  const baseHp = tier === 'easy' ? 1500 : tier === 'medium' ? 1800 : 2100;
  const jitter = tier === 'easy' ? 90 : tier === 'medium' ? 120 : 150;
  const maxHp = baseHp + Math.floor(rng() * (jitter * 2 + 1)) - jitter;
  const bossDamage =
    (tier === 'easy' ? 8 : tier === 'medium' ? 10 : 12) + (rng() < 0.5 ? 0 : 1);
  return {
    dateKey,
    dayNumber,
    tier,
    tierName: TIER_NAMES[tier],
    setIndex,
    setNumber: setIndex + 1,
    element,
    elementName: ELEMENT_NAMES[element],
    maxHp,
    bossDamage,
    weapon: weaponFor(tier, setIndex),
  };
};

/** Tomorrow's teaser: element + tier name only (no HP/weapon spoilers). */
export const getTomorrowTeaser = (
  dateKey: string
): { element: Element; elementName: string; tierName: string } => {
  const tomorrow = new Date(`${dateKey}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const boss = getBossForDate(dateKeyFor(tomorrow));
  return {
    element: boss.element,
    elementName: boss.elementName,
    tierName: boss.tierName,
  };
};

export type Waypoint = {
  /** Percent across the arena (12..88). */
  x: number;
  /** Percent down the arena (8..62). */
  y: number;
};

/**
 * Seeded movement waypoints for the day. The golem walks/dashes/teleports
 * between these in order — random-looking, but identical for every player
 * that day. All points stay inside the arena.
 */
export const getWaypoints = (dateKey: string, count = 14): Waypoint[] => {
  const rng = mulberry32(hashString(`move:${dateKey}`));
  const points: Waypoint[] = [];
  // Playtest 4 Dec 2026: waypoints near the top of the arena hide the
  // golem — the sprite is 24% wide x 51.5% tall (arena %), centred on
  // the waypoint, so y < 30% clips the purple spikes above the arena
  // edge and puts the head behind the telegraph banner; the dark body
  // then blends into the dark arena and the golem reads as "gone".
  // Keep the whole golem inside the arena with margin.
  // 5 Dec 2026: arena is 3/2 (was 4/3) so the fight fits a phone
  // screen — the golem is taller relative to the shorter arena, so
  // the floor rises to y 33%.
  for (let i = 0; i < count; i++) {
    points.push({
      x: 14 + Math.floor(rng() * 73),
      y: 33 + Math.floor(rng() * 30),
    });
  }
  return points;
};

// ---------------------------------------------------------------------------
// XP + levels (cosmetic only — XP never adds damage or HP)
// ---------------------------------------------------------------------------

export type XpBreakdown = {
  played: number;
  win: number;
  spikes: number;
  combo: number;
  shardlings: number;
  streak: number;
  total: number;
};

/**
 * XP earned for one day's fight.
 * 50 for playing (win or lose) + 50 win + 15 per spike broken +
 * 20 for reaching combo x4 + 5 per shardling smashed +
 * streak bonus: +25 at 3+ days, +50 at 7+ days (not cumulative).
 */
export const xpForResult = (input: {
  won: boolean;
  spikesBroken: number;
  bestComboMultiplier: number;
  shardlingsSmashed: number;
  streakAfter: number;
}): XpBreakdown => {
  const played = 50;
  const win = input.won ? 50 : 0;
  const spikes = input.spikesBroken * 15;
  const combo = input.bestComboMultiplier >= 4 ? 20 : 0;
  const shardlings = input.shardlingsSmashed * 5;
  const streak = input.streakAfter >= 7 ? 50 : input.streakAfter >= 3 ? 25 : 0;
  const total = played + win + spikes + combo + shardlings + streak;
  return { played, win, spikes, combo, shardlings, streak, total };
};

/** XP needed to go from level L to L+1: 100 + 50 * (L - 1). */
export const xpToNextLevel = (level: number): number => 100 + 50 * (level - 1);

export type LevelInfo = {
  level: number;
  /** XP already earned toward the next level. */
  xpIntoLevel: number;
  /** XP needed to reach the next level from this level's start. */
  xpForNextLevel: number;
};

/** Level + progress for a lifetime total XP. Level 1 starts at 0 XP. */
export const levelForTotalXp = (totalXp: number): LevelInfo => {
  let level = 1;
  let remaining = Math.max(0, totalXp);
  while (remaining >= xpToNextLevel(level)) {
    remaining -= xpToNextLevel(level);
    level += 1;
  }
  return {
    level,
    xpIntoLevel: remaining,
    xpForNextLevel: xpToNextLevel(level),
  };
};

export type CosmeticKind = 'sword' | 'arena' | 'title' | 'badge';

export type Cosmetic = {
  id: string;
  kind: CosmeticKind;
  name: string;
  levelRequired?: number;
  streakRequired?: number;
};

/** Cosmetic unlocks. Levels gate swords/arenas/titles; streaks gate badges. */
export const COSMETICS: Cosmetic[] = [
  { id: 'sword-gold', kind: 'sword', name: 'Golden Sword', levelRequired: 2 },
  {
    id: 'title-spike-breaker',
    kind: 'title',
    name: 'Spike Breaker',
    levelRequired: 3,
  },
  { id: 'arena-night', kind: 'arena', name: 'Night Arena', levelRequired: 4 },
  { id: 'sword-fire', kind: 'sword', name: 'Fire Sword', levelRequired: 5 },
  { id: 'arena-lava', kind: 'arena', name: 'Lava Arena', levelRequired: 6 },
  {
    id: 'title-golem-slayer',
    kind: 'title',
    name: 'Golem Slayer',
    levelRequired: 7,
  },
  { id: 'sword-ice', kind: 'sword', name: 'Ice Sword', levelRequired: 8 },
  {
    id: 'arena-crystal-cave',
    kind: 'arena',
    name: 'Crystal Cave',
    levelRequired: 9,
  },
  {
    id: 'badge-streak-3',
    kind: 'badge',
    name: '3-Day Streak Badge',
    streakRequired: 3,
  },
  {
    id: 'badge-streak-7',
    kind: 'badge',
    name: '7-Day Streak Badge',
    streakRequired: 7,
  },
  {
    id: 'badge-streak-30',
    kind: 'badge',
    name: '30-Day Streak Badge',
    streakRequired: 30,
  },
];

export const unlockedCosmetics = (level: number, streak: number): Cosmetic[] =>
  COSMETICS.filter(
    (c) =>
      (c.levelRequired !== undefined && level >= c.levelRequired) ||
      (c.streakRequired !== undefined && streak >= c.streakRequired)
  );

// ---------------------------------------------------------------------------
// Score: damage dealt + combo bonus + time remaining (win only)
// ---------------------------------------------------------------------------

export const scoreFor = (input: {
  damageDealt: number;
  bestComboMultiplier: number;
  timeLeftSec: number;
  won: boolean;
}): number =>
  input.damageDealt +
  input.bestComboMultiplier * 25 +
  (input.won ? input.timeLeftSec * 10 : 0);

// ---------------------------------------------------------------------------
// Fight history (one entry per accepted submit, newest first, max 30)
// ---------------------------------------------------------------------------

/** Max fight-history entries kept per player. */
export const HISTORY_MAX_ENTRIES = 30;

export type FightHistoryEntry = {
  dateKey: string;
  tierName: string;
  elementName: string;
  won: boolean;
  score: number;
  timeMs: number;
  damageDealt: number;
  /** Epoch ms of the submit (sorted-set score). */
  submittedAt: number;
};

/** Build one history entry from an accepted fight result. */
export const historyEntryFor = (input: {
  result: { won: boolean; score: number; timeMs: number; damageDealt: number };
  boss: BossSpec;
  dateKey: string;
  submittedAt: number;
}): FightHistoryEntry => ({
  dateKey: input.dateKey,
  tierName: input.boss.tierName,
  elementName: input.boss.elementName,
  won: input.result.won,
  score: input.result.score,
  timeMs: input.result.timeMs,
  damageDealt: input.result.damageDealt,
  submittedAt: input.submittedAt,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Parse stored history members (JSON strings) back into entries.
 * Corrupt JSON and entries missing required fields are skipped, never crash.
 */
export const parseHistoryEntries = (members: string[]): FightHistoryEntry[] => {
  const out: FightHistoryEntry[] = [];
  for (const member of members) {
    let value: unknown;
    try {
      value = JSON.parse(member) as unknown;
    } catch {
      continue;
    }
    if (!isRecord(value)) continue;
    if (
      typeof value.dateKey !== 'string' ||
      typeof value.won !== 'boolean' ||
      typeof value.score !== 'number' ||
      typeof value.timeMs !== 'number' ||
      typeof value.submittedAt !== 'number'
    ) {
      continue;
    }
    out.push({
      dateKey: value.dateKey,
      tierName: typeof value.tierName === 'string' ? value.tierName : '',
      elementName:
        typeof value.elementName === 'string' ? value.elementName : '',
      won: value.won,
      score: value.score,
      timeMs: value.timeMs,
      damageDealt:
        typeof value.damageDealt === 'number' ? value.damageDealt : 0,
      submittedAt: value.submittedAt,
    });
  }
  return out;
};

// ---------------------------------------------------------------------------
// Leaderboard merge (client-side)
// ---------------------------------------------------------------------------

/** One leaderboard row. Structurally identical to LeaderboardEntry in api.ts. */
export type BoardEntry = {
  username: string;
  score: number;
  won: boolean;
  timeMs: number;
};

/**
 * Insert (or replace) one entry into a leaderboard: deduped by username,
 * sorted best-first (score desc, faster time breaks ties), capped at limit.
 * Used optimistically on the result screen so a just-submitted score shows
 * immediately even before the server refresh lands.
 */
export const insertLeaderboardEntry = (
  entries: BoardEntry[],
  entry: BoardEntry,
  limit = 10
): BoardEntry[] => {
  const merged = [
    ...entries.filter((e) => e.username !== entry.username),
    entry,
  ].sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
  return merged.slice(0, limit);
};

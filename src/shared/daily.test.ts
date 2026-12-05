import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateKeyFor,
  dayNumberFor,
  tierForDay,
  setIndexForDay,
  weaponFor,
  WEAPON_SETS,
  WEAPON_SPRITE_FILES,
  getBossForDate,
  getTomorrowTeaser,
  getWaypoints,
  historyEntryFor,
  insertLeaderboardEntry,
  mulberry32,
  hashString,
  parseHistoryEntries,
  xpForResult,
  xpToNextLevel,
  levelForTotalXp,
  unlockedCosmetics,
  scoreFor,
} from './daily.ts';

describe('date helpers', () => {
  it('dateKeyFor uses the UTC date', () => {
    assert.equal(
      dateKeyFor(new Date('2026-12-02T00:30:00+07:00')),
      '2026-12-01'
    );
    assert.equal(dateKeyFor(new Date('2026-12-02T10:00:00Z')), '2026-12-02');
  });

  it('epoch day 0 is 2026-12-01', () => {
    assert.equal(dayNumberFor('2026-12-01'), 0);
    assert.equal(dayNumberFor('2026-12-02'), 1);
    assert.equal(dayNumberFor('2026-12-31'), 30);
    assert.equal(dayNumberFor('2026-11-30'), -1);
  });
});

describe('tier / set rotation', () => {
  it('tier rotates easy -> medium -> hard every 3 days', () => {
    assert.equal(tierForDay(0), 'easy');
    assert.equal(tierForDay(1), 'medium');
    assert.equal(tierForDay(2), 'hard');
    assert.equal(tierForDay(3), 'easy');
    assert.equal(tierForDay(4), 'medium');
    assert.equal(tierForDay(5), 'hard');
  });

  it('set index changes every 3 days and wraps after 10 sets (30 days)', () => {
    assert.equal(setIndexForDay(0), 0);
    assert.equal(setIndexForDay(2), 0);
    assert.equal(setIndexForDay(3), 1);
    assert.equal(setIndexForDay(27), 9);
    assert.equal(setIndexForDay(29), 9);
    assert.equal(setIndexForDay(30), 0);
    assert.equal(setIndexForDay(60), 0);
  });

  it('there are exactly 10 weapon sets', () => {
    assert.equal(WEAPON_SETS.length, 10);
    for (const set of WEAPON_SETS) {
      assert.ok(set.medium.length > 0);
      assert.ok(set.hard.length > 0);
      assert.notEqual(set.medium, set.hard);
    }
  });

  it('easy tier is always bare-fisted, medium/hard carry the set weapon', () => {
    assert.equal(weaponFor('easy', 0), null);
    assert.equal(weaponFor('medium', 0), 'Stone Mace');
    assert.equal(weaponFor('hard', 0), 'Crystal Hammer');
    assert.equal(weaponFor('medium', 9), 'Thorn Whip');
    assert.equal(weaponFor('hard', 9), 'Twin Crystal Swords');
  });

  it('every weapon in the sets has one of the 12 new full-body sprites', () => {
    // 5 Dec 2026: the 12 redesigns replaced every old weapon name, so
    // no slot may reference a weapon without a sprite — an unmapped
    // weapon would fall back to the base golem + SVG overlay.
    const spriteNames = Object.keys(WEAPON_SPRITE_FILES);
    assert.equal(spriteNames.length, 12);
    for (const set of WEAPON_SETS) {
      assert.ok(
        spriteNames.includes(set.medium),
        `medium weapon ${set.medium} has no sprite`
      );
      assert.ok(
        spriteNames.includes(set.hard),
        `hard weapon ${set.hard} has no sprite`
      );
    }
    // Every one of the 12 designs is actually used by at least one slot.
    for (const name of spriteNames) {
      assert.ok(
        WEAPON_SETS.some((s) => s.medium === name || s.hard === name),
        `weapon ${name} has a sprite but no slot uses it`
      );
    }
  });
});

describe('daily boss generator', () => {
  it('is deterministic: same date gives the same boss', () => {
    const a = getBossForDate('2026-12-05');
    const b = getBossForDate('2026-12-05');
    assert.deepEqual(a, b);
  });

  it('differs across days', () => {
    const a = getBossForDate('2026-12-05');
    const b = getBossForDate('2026-12-06');
    assert.notEqual(a.maxHp, b.maxHp);
    assert.notEqual(a.tier, b.tier);
  });

  it('HP stays inside the tier band', () => {
    // 2026-12-01 = day 0 = easy, 2026-12-02 = medium, 2026-12-03 = hard
    const easy = getBossForDate('2026-12-01');
    const medium = getBossForDate('2026-12-02');
    const hard = getBossForDate('2026-12-03');
    assert.equal(easy.tier, 'easy');
    assert.ok(easy.maxHp >= 1410 && easy.maxHp <= 1590);
    assert.equal(medium.tier, 'medium');
    assert.ok(medium.maxHp >= 1680 && medium.maxHp <= 1920);
    assert.equal(hard.tier, 'hard');
    assert.ok(hard.maxHp >= 1950 && hard.maxHp <= 2250);
  });

  it('tomorrow teaser matches tomorrow boss element + tier', () => {
    const teaser = getTomorrowTeaser('2026-12-02');
    const tomorrow = getBossForDate('2026-12-03');
    assert.equal(teaser.element, tomorrow.element);
    assert.equal(teaser.tierName, tomorrow.tierName);
  });

  it('waypoints are deterministic, in-bounds, and count-correct', () => {
    const a = getWaypoints('2026-12-05');
    const b = getWaypoints('2026-12-05');
    assert.deepEqual(a, b);
    assert.equal(a.length, 14);
    for (const p of a) {
      assert.ok(p.x >= 14 && p.x <= 86, `x ${p.x} out of bounds`);
      assert.ok(p.y >= 33 && p.y <= 62, `y ${p.y} out of bounds`);
    }
    const other = getWaypoints('2026-12-06');
    assert.notDeepEqual(a, other);
  });
});

describe('seeded RNG', () => {
  it('mulberry32 is deterministic per seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    assert.equal(a(), b());
    assert.equal(a(), b());
    assert.ok(a() >= 0 && a() < 1);
  });

  it('hashString is stable and differs per input', () => {
    assert.equal(hashString('boss:2026-12-05'), hashString('boss:2026-12-05'));
    assert.notEqual(
      hashString('boss:2026-12-05'),
      hashString('boss:2026-12-06')
    );
  });
});

describe('XP', () => {
  it('losing still earns the 50 play XP', () => {
    const xp = xpForResult({
      won: false,
      spikesBroken: 0,
      bestComboMultiplier: 1,
      shardlingsSmashed: 0,
      streakAfter: 1,
    });
    assert.equal(xp.total, 50);
  });

  it('win + 2 spikes + combo x4 + streak 5 matches the documented example (175)', () => {
    const xp = xpForResult({
      won: true,
      spikesBroken: 2,
      bestComboMultiplier: 4,
      shardlingsSmashed: 0,
      streakAfter: 5,
    });
    assert.equal(xp.total, 175);
    assert.deepEqual(xp, {
      played: 50,
      win: 50,
      spikes: 30,
      combo: 20,
      shardlings: 0,
      streak: 25,
      total: 175,
    });
  });

  it('streak 7 gives +50 (not +25+50)', () => {
    const xp = xpForResult({
      won: false,
      spikesBroken: 0,
      bestComboMultiplier: 1,
      shardlingsSmashed: 0,
      streakAfter: 7,
    });
    assert.equal(xp.streak, 50);
    assert.equal(xp.total, 100);
  });

  it('shardlings pay 5 XP each', () => {
    const xp = xpForResult({
      won: false,
      spikesBroken: 0,
      bestComboMultiplier: 1,
      shardlingsSmashed: 4,
      streakAfter: 1,
    });
    assert.equal(xp.shardlings, 20);
  });
});

describe('levels', () => {
  it('level-up costs grow by 50 each level (100, 150, 200, ...)', () => {
    assert.equal(xpToNextLevel(1), 100);
    assert.equal(xpToNextLevel(2), 150);
    assert.equal(xpToNextLevel(3), 200);
    assert.equal(xpToNextLevel(10), 550);
  });

  it('levelForTotalXp tracks progress across thresholds', () => {
    assert.deepEqual(levelForTotalXp(0), {
      level: 1,
      xpIntoLevel: 0,
      xpForNextLevel: 100,
    });
    assert.deepEqual(levelForTotalXp(99), {
      level: 1,
      xpIntoLevel: 99,
      xpForNextLevel: 100,
    });
    assert.deepEqual(levelForTotalXp(100), {
      level: 2,
      xpIntoLevel: 0,
      xpForNextLevel: 150,
    });
    assert.deepEqual(levelForTotalXp(249), {
      level: 2,
      xpIntoLevel: 149,
      xpForNextLevel: 150,
    });
    assert.deepEqual(levelForTotalXp(250), {
      level: 3,
      xpIntoLevel: 0,
      xpForNextLevel: 200,
    });
  });
});

describe('cosmetics', () => {
  it('unlocks follow level and streak gates', () => {
    const fresh = unlockedCosmetics(1, 1);
    assert.equal(fresh.length, 0);
    const mid = unlockedCosmetics(5, 3);
    const ids = mid.map((c) => c.id);
    assert.ok(ids.includes('sword-gold'));
    assert.ok(ids.includes('title-spike-breaker'));
    assert.ok(ids.includes('arena-night'));
    assert.ok(ids.includes('sword-fire'));
    assert.ok(ids.includes('badge-streak-3'));
    assert.ok(!ids.includes('arena-lava'));
    assert.ok(!ids.includes('badge-streak-7'));
  });
});

describe('score', () => {
  it('win adds the time bonus, loss does not', () => {
    assert.equal(
      scoreFor({
        damageDealt: 300,
        bestComboMultiplier: 4,
        timeLeftSec: 120,
        won: true,
      }),
      300 + 100 + 1200
    );
    assert.equal(
      scoreFor({
        damageDealt: 300,
        bestComboMultiplier: 4,
        timeLeftSec: 120,
        won: false,
      }),
      300 + 100
    );
  });
});

describe('fight history', () => {
  it('historyEntryFor copies result + boss fields', () => {
    const boss = getBossForDate('2026-12-03');
    const entry = historyEntryFor({
      result: { won: true, score: 3205, timeMs: 21_000, damageDealt: 365 },
      boss,
      dateKey: '2026-12-03',
      submittedAt: 1_700_000_000_000,
    });
    assert.deepEqual(entry, {
      dateKey: '2026-12-03',
      tierName: 'Hard',
      elementName: boss.elementName,
      won: true,
      score: 3205,
      timeMs: 21_000,
      damageDealt: 365,
      submittedAt: 1_700_000_000_000,
    });
  });

  it('parseHistoryEntries keeps valid entries, skips corrupt or incomplete ones', () => {
    const good = JSON.stringify({
      dateKey: '2026-12-03',
      tierName: 'Hard',
      elementName: 'Lightning',
      won: true,
      score: 3205,
      timeMs: 21_000,
      damageDealt: 365,
      submittedAt: 1_700_000_000_000,
    });
    const entries = parseHistoryEntries([
      good,
      'not json at all',
      JSON.stringify({ dateKey: '2026-12-02', won: true }),
      JSON.stringify({
        dateKey: '2026-12-02',
        won: false,
        score: 100,
        timeMs: 60_000,
        submittedAt: 1,
      }),
    ]);
    assert.equal(entries.length, 2);
    assert.equal(entries[0]?.dateKey, '2026-12-03');
    assert.equal(entries[0]?.score, 3205);
    // Missing optional fields default to safe values, required ones are enforced.
    assert.equal(entries[1]?.tierName, '');
    assert.equal(entries[1]?.damageDealt, 0);
  });
});

describe('leaderboard merge', () => {
  it('inserts a new entry sorted best-first', () => {
    const board = insertLeaderboardEntry(
      [
        { username: 'a', score: 3000, won: true, timeMs: 60_000 },
        { username: 'b', score: 1000, won: false, timeMs: 120_000 },
      ],
      { username: 'c', score: 2000, won: true, timeMs: 90_000 }
    );
    assert.deepEqual(
      board.map((e) => e.username),
      ['a', 'c', 'b']
    );
  });

  it('replaces the same username instead of duplicating, and caps at 10', () => {
    const existing = Array.from({ length: 10 }, (_, i) => ({
      username: `u${i}`,
      score: 1000 - i * 10,
      won: true,
      timeMs: 60_000 + i * 1000,
    }));
    const board = insertLeaderboardEntry(existing, {
      username: 'u5',
      score: 5000,
      won: true,
      timeMs: 30_000,
    });
    assert.equal(board.length, 10);
    assert.equal(board[0]?.username, 'u5');
    assert.equal(board.filter((e) => e.username === 'u5').length, 1);
  });

  it('faster time breaks a score tie', () => {
    const board = insertLeaderboardEntry(
      [{ username: 'a', score: 2000, won: true, timeMs: 90_000 }],
      { username: 'b', score: 2000, won: true, timeMs: 30_000 }
    );
    assert.equal(board[0]?.username, 'b');
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getBossForDate, getWaypoints } from './daily.ts';
import type { BossSpec } from './daily.ts';
import {
  applyAttack,
  initialFight,
  SPIKE_HP,
} from './fight.ts';
import type { FightState } from './fight.ts';
import { deriveFightAudioEvents } from './fight-audio.ts';
import type { FightAudioEvent } from './fight-audio.ts';

// Small boss (100 HP) so thresholds are reachable in a few attacks.
const boss: BossSpec = { ...getBossForDate('2026-12-06'), maxHp: 100, tier: 'easy' };
const waypoints = getWaypoints(boss.dateKey);
const T0 = 1_000_000;

const fresh = (): FightState => initialFight(boss, waypoints, T0);

const click = (s: FightState, target: 'body' | 'spike-left' | 'spike-right' = 'body') =>
  applyAttack(s, { target, heavy: false, now: T0, x: 50, y: 40 }, waypoints);

const kinds = (events: FightAudioEvent[]): string[] =>
  events.map((e) => (e.kind === 'voice' ? `voice:${e.key}` : e.kind));

describe('deriveFightAudioEvents', () => {
  it('same state object emits nothing', () => {
    const s = fresh();
    assert.deepEqual(
      deriveFightAudioEvents(s, s, { lastAttack: null, bossMaxHp: 100 }),
      []
    );
  });

  it('accepted basic attack plays tap; whiff (out of stamina) is silent', () => {
    const s0 = fresh();
    const s1 = click(s0);
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s0, s1, { lastAttack: 'basic', bossMaxHp: 100 })),
      ['tap']
    );
    // Whiff: stamina 0 -> only a float/notice change, no HP change.
    const exhausted = { ...s0, stamina: 0 };
    const s2 = click(exhausted);
    assert.equal(s2.bossHp, s0.bossHp);
    assert.deepEqual(
      kinds(deriveFightAudioEvents(exhausted, s2, { lastAttack: 'basic', bossMaxHp: 100 })),
      []
    );
  });

  it('accepted heavy attack plays heavy; heavy on cooldown is silent', () => {
    const s0 = fresh();
    const s1 = applyAttack(
      s0,
      { target: 'body', heavy: true, now: T0, x: 50, y: 40 },
      waypoints
    );
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s0, s1, { lastAttack: 'heavy', bossMaxHp: 100 })),
      ['heavy']
    );
    // Cooldown: applyAttack returns the same object.
    const s2 = applyAttack(
      s1,
      { target: 'body', heavy: true, now: T0, x: 50, y: 40 },
      waypoints
    );
    assert.equal(s2, s1);
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s1, s2, { lastAttack: 'heavy', bossMaxHp: 100 })),
      []
    );
  });

  it('combo: hits 2 -> double-hit, hits 3 -> triple-hit, hits 4 -> nothing new', () => {
    let s = fresh();
    const step = () => {
      const next = click(s);
      const ev = deriveFightAudioEvents(s, next, { lastAttack: 'basic', bossMaxHp: 100 });
      s = next;
      return ev;
    };
    assert.deepEqual(kinds(step()), ['tap']);
    assert.deepEqual(kinds(step()), ['tap', 'voice:doubleHit']);
    assert.deepEqual(kinds(step()), ['tap', 'voice:tripleHit']);
    assert.deepEqual(kinds(step()), ['tap']);
  });

  it('first spike break -> crystal-breaking + armor-shattered; second -> crystal-breaking + core-exposed (once)', () => {
    let s = fresh();
    const spikeClick = () => {
      const next = click(s, 'spike-left');
      const ev = deriveFightAudioEvents(s, next, { lastAttack: 'basic', bossMaxHp: 100 });
      s = next;
      return ev;
    };
    // Spike has 30 HP, one click deals 10 -> 3 clicks to break.
    // (Consecutive hits also fire the combo lines on clicks 2 and 3.)
    assert.deepEqual(kinds(spikeClick()), ['tap']);
    assert.deepEqual(kinds(spikeClick()), ['tap', 'voice:doubleHit']);
    assert.deepEqual(kinds(spikeClick()), [
      'tap',
      'crystalBreaking',
      'voice:armorShattered',
      'voice:tripleHit',
    ]);
    // Second spike: same, but the break exposes the core.
    const spikeClickRight = () => {
      const next = click(s, 'spike-right');
      const ev = deriveFightAudioEvents(s, next, { lastAttack: 'basic', bossMaxHp: 100 });
      s = next;
      return ev;
    };
    assert.deepEqual(kinds(spikeClickRight()), ['tap']);
    assert.deepEqual(kinds(spikeClickRight()), ['tap']);
    assert.deepEqual(kinds(spikeClickRight()), [
      'tap',
      'crystalBreaking',
      'voice:coreExposed',
    ]);
    // Core is exposed now; further body clicks must not repeat it.
    const beforeBody = s;
    const afterBody = click(s);
    assert.deepEqual(
      kinds(
        deriveFightAudioEvents(beforeBody, afterBody, {
          lastAttack: 'basic',
          bossMaxHp: 100,
        })
      ),
      ['tap']
    );
  });

  it('boss HP crossing below 25% plays finish-it once', () => {
    const s0 = { ...fresh(), bossHp: 30, hits: 0 };
    const s1 = click(s0); // 30 -> 20 (10 dmg, combo x1)
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s0, s1, { lastAttack: 'basic', bossMaxHp: 100 })),
      ['tap', 'voice:finishIt']
    );
    // Already below 25%: no repeat (but the combo line still fires).
    const s2 = click(s1);
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s1, s2, { lastAttack: 'basic', bossMaxHp: 100 })),
      ['tap', 'voice:doubleHit']
    );
  });

  it('first telegraph no longer plays golem-awakens (it plays at FIGHT in the opening countdown); player HP loss plays player-hit; dodge acceptance plays dodge', () => {
    const s0 = fresh();
    const s1: FightState = {
      ...s0,
      telegraph: { kind: 'slam', resolveAt: T0 + 1500 },
    };
    // The telegraph trigger was removed 6 Dec 2026: golem-awakens now
    // plays once at FIGHT in the opening countdown (game.tsx), so a
    // telegraph must not emit it from a state transition.
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s0, s1, { lastAttack: null, bossMaxHp: 100 })),
      []
    );
    const s2 = { ...s1, playerHp: s1.playerHp - 11 };
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s1, s2, { lastAttack: null, bossMaxHp: 100 })),
      ['playerHit']
    );
    const s3 = { ...s2, dodgeReadyAt: T0 + 3000, dodgeUntil: T0 + 1000 };
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s2, s3, { lastAttack: null, bossMaxHp: 100 })),
      ['dodge']
    );
  });

  it('golem-awakens is never emitted from state transitions (a second telegraph also stays silent)', () => {
    const s0 = fresh();
    const s1: FightState = {
      ...s0,
      telegraph: { kind: 'slam', resolveAt: T0 + 1500 },
    };
    const s2: FightState = { ...s1, telegraph: null };
    const s3: FightState = {
      ...s2,
      telegraph: { kind: 'dash', resolveAt: T0 + 1500 },
    };
    for (const [prev, next] of [
      [s0, s1],
      [s1, s2],
      [s2, s3],
    ] as Array<[FightState, FightState]>) {
      assert.ok(
        !kinds(
          deriveFightAudioEvents(prev, next, { lastAttack: null, bossMaxHp: 100 })
        ).includes('voice:golemAwakens')
      );
    }
  });

  it('fight won plays core-explosion + golem-defeated (boss death is the core explosion)', () => {
    const s0 = { ...fresh(), bossHp: 10, hits: 0 };
    const s1 = click(s0); // 10 -> 0, status won
    assert.equal(s1.status, 'won');
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s0, s1, { lastAttack: 'basic', bossMaxHp: 100 })),
      ['tap', 'coreExplosion', 'voice:golemDefeated']
    );
  });

  it('fight lost emits no voice here (you-have-fallen plays at the result screen)', () => {
    const s0 = { ...fresh(), playerHp: 5 };
    const s1: FightState = { ...s0, playerHp: 0, status: 'lost', endReason: 'Your HP is gone!' };
    assert.deepEqual(
      kinds(deriveFightAudioEvents(s0, s1, { lastAttack: null, bossMaxHp: 100 })),
      ['playerHit']
    );
  });

  it('spike HP constant is 30 (sanity: 3 clicks break a spike)', () => {
    assert.equal(SPIKE_HP, 30);
  });
});

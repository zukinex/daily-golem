import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  phaseForHpFraction,
  comboMultiplierForHits,
  damageForAttack,
  surpriseTriggerAt,
  surpriseDamage,
  CLICK_DAMAGE,
  HEAVY_DAMAGE,
  CORE_MULTIPLIER,
} from './fight.ts';

describe('phases', () => {
  it('phase 1 above 2/3 HP, phase 2 in the middle, phase 3 at/below 1/3', () => {
    assert.equal(phaseForHpFraction(1), 1);
    assert.equal(phaseForHpFraction(0.67), 1);
    assert.equal(phaseForHpFraction(0.66), 2);
    assert.equal(phaseForHpFraction(0.5), 2);
    assert.equal(phaseForHpFraction(0.34), 2);
    assert.equal(phaseForHpFraction(0.33), 3);
    assert.equal(phaseForHpFraction(0), 3);
  });
});

describe('combo', () => {
  it('multiplier rises every 5 hits and caps at x4', () => {
    assert.equal(comboMultiplierForHits(0), 1);
    assert.equal(comboMultiplierForHits(4), 1);
    assert.equal(comboMultiplierForHits(5), 2);
    assert.equal(comboMultiplierForHits(9), 2);
    assert.equal(comboMultiplierForHits(10), 3);
    assert.equal(comboMultiplierForHits(15), 4);
    assert.equal(comboMultiplierForHits(100), 4);
  });
});

describe('attack damage', () => {
  it('click is 10, heavy is 25, scaled by combo', () => {
    assert.equal(
      damageForAttack({ heavy: false, comboMultiplier: 1, target: 'body', coreExposed: false }),
      CLICK_DAMAGE
    );
    assert.equal(
      damageForAttack({ heavy: true, comboMultiplier: 1, target: 'body', coreExposed: false }),
      HEAVY_DAMAGE
    );
    assert.equal(
      damageForAttack({ heavy: false, comboMultiplier: 4, target: 'body', coreExposed: false }),
      CLICK_DAMAGE * 4
    );
  });

  it('exposed core doubles BODY damage only, never spike damage', () => {
    assert.equal(
      damageForAttack({ heavy: false, comboMultiplier: 1, target: 'body', coreExposed: true }),
      CLICK_DAMAGE * CORE_MULTIPLIER
    );
    assert.equal(
      damageForAttack({ heavy: false, comboMultiplier: 2, target: 'spike-left', coreExposed: true }),
      CLICK_DAMAGE * 2
    );
    assert.equal(
      damageForAttack({ heavy: true, comboMultiplier: 2, target: 'spike-right', coreExposed: true }),
      HEAVY_DAMAGE * 2
    );
  });
});

describe('surprise triggers', () => {
  const fresh = () => ({
    minions50: false,
    lightning30: false,
    fire20: false,
    shadowAfterMinions: false,
  });

  it('easy tier never triggers surprises', () => {
    assert.equal(
      surpriseTriggerAt({ tier: 'easy', hpFraction: 0.4, fired: fresh(), minionWaveDefeated: false }),
      null
    );
    assert.equal(
      surpriseTriggerAt({ tier: 'easy', hpFraction: 0.1, fired: fresh(), minionWaveDefeated: true }),
      null
    );
  });

  it('medium: 3 minions at 50%, lightning once at 30%', () => {
    const t1 = surpriseTriggerAt({
      tier: 'medium',
      hpFraction: 0.5,
      fired: fresh(),
      minionWaveDefeated: false,
    });
    assert.deepEqual(t1, { kind: 'spawn-minions', minionCount: 3 });

    const fired = { ...fresh(), minions50: true };
    const t2 = surpriseTriggerAt({
      tier: 'medium',
      hpFraction: 0.3,
      fired,
      minionWaveDefeated: false,
    });
    assert.deepEqual(t2, { kind: 'lightning' });

    // One-time: lightning does not fire twice.
    const fired2 = { ...fired, lightning30: true };
    assert.equal(
      surpriseTriggerAt({ tier: 'medium', hpFraction: 0.2, fired: fired2, minionWaveDefeated: false }),
      null
    );
  });

  it('hard: 5 minions at 50%, shadow weapons after the wave dies, fire once at 20%', () => {
    const t1 = surpriseTriggerAt({
      tier: 'hard',
      hpFraction: 0.5,
      fired: fresh(),
      minionWaveDefeated: false,
    });
    assert.deepEqual(t1, { kind: 'spawn-minions', minionCount: 5 });

    // Shadow weapons only after the minion wave is fully defeated.
    const fired = { ...fresh(), minions50: true };
    assert.equal(
      surpriseTriggerAt({ tier: 'hard', hpFraction: 0.4, fired, minionWaveDefeated: false }),
      null
    );
    const t2 = surpriseTriggerAt({
      tier: 'hard',
      hpFraction: 0.4,
      fired,
      minionWaveDefeated: true,
    });
    assert.deepEqual(t2, { kind: 'shadow-weapons', shadowCount: 7 });

    const fired2 = { ...fired, shadowAfterMinions: true };
    const t3 = surpriseTriggerAt({
      tier: 'hard',
      hpFraction: 0.2,
      fired: fired2,
      minionWaveDefeated: true,
    });
    assert.deepEqual(t3, { kind: 'fire' });
  });

  it('surprise damage scales off boss damage', () => {
    assert.equal(surpriseDamage('lightning', 10), 15);
    assert.equal(surpriseDamage('fire', 10), 20);
    assert.equal(surpriseDamage('shadow-weapons', 12), 17);
    assert.equal(surpriseDamage('spawn-minions', 10), 0);
  });
});

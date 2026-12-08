// Daily Golem — arm-layer registry tests (8 Dec 2026, v13).
// Phase 2: every cutout weapon uses the separate shoulder-pivoting
// arm layer, and left-hand pairs (anchor past the centre) are
// classified as such so they render static in the left fist instead
// of orbiting the right shoulder pivot.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPON_CUTOUT_GEOMETRY } from './daily.ts';
import {
  ARM_LAYER_WEAPONS,
  LEFT_ARM_WEAPONS,
  isRightSideAnchor,
  usesArmLayer,
  usesLeftArmLayer,
} from './armLayer.ts';

describe('arm layer registry (Phase 2)', () => {
  it('every weapon with cutout geometry uses the arm layer', () => {
    const weapons = Object.keys(WEAPON_CUTOUT_GEOMETRY);
    assert.equal(weapons.length, 12);
    for (const weapon of weapons) {
      assert.equal(
        usesArmLayer(weapon),
        true,
        `weapon ${weapon} has cutout geometry but is not in ARM_LAYER_WEAPONS`
      );
      assert.equal(
        ARM_LAYER_WEAPONS.has(weapon),
        true,
        `weapon ${weapon} is missing from ARM_LAYER_WEAPONS`
      );
    }
  });

  it('bare fists (no weapon) do not use the arm layer', () => {
    assert.equal(usesArmLayer(null), false);
  });
});

describe('left arm layer registry (v15)', () => {
  it('exactly Spiked Chain and Crystal Scythe use the left arm layer', () => {
    assert.deepEqual([...LEFT_ARM_WEAPONS].sort(), [
      'Crystal Scythe',
      'Spiked Chain',
    ]);
    for (const weapon of LEFT_ARM_WEAPONS) {
      assert.equal(usesLeftArmLayer(weapon), true, `weapon ${weapon}`);
    }
  });

  it('the left-arm weapons are exactly the left-hand primaries', () => {
    const leftPrimaries = Object.entries(WEAPON_CUTOUT_GEOMETRY)
      .filter(([, geo]) => !isRightSideAnchor(geo.primary.anchorLeft))
      .map(([name]) => name)
      .sort();
    assert.deepEqual(leftPrimaries, [...LEFT_ARM_WEAPONS].sort());
  });

  it('right-hand weapons and bare fists do not use the left arm layer', () => {
    assert.equal(usesLeftArmLayer('Crystal Sword'), false);
    assert.equal(usesLeftArmLayer('Stone Mace'), false);
    assert.equal(usesLeftArmLayer('Twin Crystal Swords'), false);
    assert.equal(usesLeftArmLayer(null), false);
  });

  it('left-arm weapons still use the arm layer (they are in ARM_LAYER_WEAPONS)', () => {
    for (const weapon of LEFT_ARM_WEAPONS) {
      assert.equal(
        usesArmLayer(weapon),
        true,
        `weapon ${weapon} must stay in ARM_LAYER_WEAPONS`
      );
    }
  });
});

describe('anchor side classification', () => {
  it('right-hand anchors (left side of the container) ride the arm', () => {
    for (const anchor of ['18%', '23%', '24%']) {
      assert.equal(isRightSideAnchor(anchor), true, `anchor ${anchor}`);
    }
  });

  it('left-hand anchors (right side of the container) stay static', () => {
    for (const anchor of ['74%', '82%']) {
      assert.equal(isRightSideAnchor(anchor), false, `anchor ${anchor}`);
    }
  });

  it('exactly the left-hand pairs are classified left-hand', () => {
    // Primary pairs: only Spiked Chain (74%) and Crystal Scythe (82%)
    // are left-hand; the other 10 primaries are right-hand.
    const leftPrimaries = Object.entries(WEAPON_CUTOUT_GEOMETRY)
      .filter(([, geo]) => !isRightSideAnchor(geo.primary.anchorLeft))
      .map(([name]) => name)
      .sort();
    assert.deepEqual(leftPrimaries, ['Crystal Scythe', 'Spiked Chain']);
    // Second pairs: only Twin Crystal Swords has one, and it is left-hand.
    const twin = WEAPON_CUTOUT_GEOMETRY['Twin Crystal Swords'];
    assert.ok(twin);
    assert.ok(twin.second);
    assert.equal(isRightSideAnchor(twin.second.anchorLeft), false);
    const withSecond = Object.entries(WEAPON_CUTOUT_GEOMETRY).filter(
      ([, geo]) => geo.second !== undefined
    );
    assert.equal(withSecond.length, 1);
  });
});

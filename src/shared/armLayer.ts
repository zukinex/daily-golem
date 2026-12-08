// Daily Golem — arm-layer registry (shared, unit-testable).
// Which weapons use the separate shoulder-pivoting arm layer, and
// which weapon-pair anchors sit on the golem's right side (the
// articulated arm side). This module is self-contained (no imports)
// so it can be unit-tested under node --experimental-strip-types,
// which cannot resolve extensionless relative imports.
// spriteAssets.ts (client) re-exports these for the renderer.

/**
 * Weapons whose right arm is a separate shoulder-pivoting layer
 * (Phase 1 pilot: Crystal Sword only; Phase 2, 8 Dec 2026: all 12).
 * The arm/body layers are shared per state, so attaching a weapon is
 * just its existing cutout/grip + geometry (WEAPON_CUTOUT_GEOMETRY),
 * no new art per weapon.
 *
 * Two weapons are LEFT-hand (anchor past the centre) and ride the
 * LEFT arm layer instead (v15, 8 Dec 2026) — see LEFT_ARM_WEAPONS
 * below. They use the left arm layer (the left arm is articulated
 * and swings on boss attacks); their cutout/grip ride in the left
 * arm group, not static in the left fist.
 */
export const ARM_LAYER_WEAPONS: ReadonlySet<string> = new Set([
  'Crystal Sword',
  'Stone Mace',
  'Crystal Trident',
  'Crystal Axe',
  'Spiked Chain',
  'Spiked Shield',
  'Crystal Spear',
  'Crystal Bow',
  'Crystal Scythe',
  'Crystal Hammer',
  'Thorn Whip',
  'Twin Crystal Swords',
]);

/** True when this weapon's arm is a separate shoulder-pivoting layer. */
export const usesArmLayer = (weapon: string | null): boolean =>
  weapon !== null && ARM_LAYER_WEAPONS.has(weapon);

/**
 * Weapons whose LEFT arm is a separate shoulder-pivoting layer
 * (v15, 8 Dec 2026). Spiked Chain and Crystal Scythe are left-hand
 * (anchor past the centre): the weapon sits in the LEFT fist, so the
 * hand that holds the weapon must be the one that moves — the left
 * arm is cut out of the base sprite (same cut-don't-re-render method
 * as the right arm, mirrored) and pivots at the LEFT shoulder
 * (77.7% left, 41.8% top). The right arm stays baked into the body
 * (static) for these weapons. Twin Crystal Swords' second pair is
 * also left-hand but stays static (v13) — it is NOT in this set.
 */
export const LEFT_ARM_WEAPONS: ReadonlySet<string> = new Set([
  'Spiked Chain',
  'Crystal Scythe',
]);

/** True when this weapon's LEFT arm is a separate shoulder-pivoting layer. */
export const usesLeftArmLayer = (weapon: string | null): boolean =>
  weapon !== null && LEFT_ARM_WEAPONS.has(weapon);

/**
 * True when a weapon-pair anchor sits on the golem's RIGHT side (the
 * articulated right-arm side). The right arm layer pivots at 22.3%
 * left; a pair anchored past the centre (>50% left) is held in the
 * LEFT fist. Left-hand pairs: Spiked Chain (74%), Crystal Scythe
 * (82%), Twin Crystal Swords second pair (82%). Chain and Scythe
 * ride the LEFT arm layer (v15); Twin's second pair stays static in
 * the left fist (v13) — it cannot orbit either shoulder pivot, so
 * it renders static and the right arm swings empty (a punch) on
 * boss attacks for that pair.
 */
export const isRightSideAnchor = (anchorLeft: string): boolean =>
  Number.parseFloat(anchorLeft) < 50;

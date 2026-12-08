// Daily Golem — Option B sprite assets.
// Files live in public/sprites/ and are copied verbatim to dist/client/
// (same pattern as public/music.mp3). They are referenced by relative
// URL — never imported into the JS bundle, so the splash entry point
// stays light and the game bundle does not grow with the art.

import { WEAPON_CUTOUT_FILES, WEAPON_CUTOUT_FILES_2, WEAPON_GRIP_FILES, WEAPON_GRIP_FILES_2, WEAPON_SPRITE_FILES, WEAPON_STATIC_GRIP_FILES } from '../../shared/daily';

export const SPRITE_URLS = {
  playerIdle: 'sprites/player-idle.webp',
  golemIntact: 'sprites/golem-intact.webp',
  golemSpikeLeftBroken: 'sprites/golem-spike-left-broken.webp',
  golemSpikeRightBroken: 'sprites/golem-spike-right-broken.webp',
  golemCoreExposed: 'sprites/golem-core-exposed.webp',
  arenaBg: 'sprites/arena-bg.webp',
} as const;

export const GOLEM_SPRITE_URLS = [
  SPRITE_URLS.golemIntact,
  SPRITE_URLS.golemSpikeLeftBroken,
  SPRITE_URLS.golemSpikeRightBroken,
  SPRITE_URLS.golemCoreExposed,
] as const;

/**
 * Separate arm layer (11 Dec 2026 pilot, Crystal Sword only) — the
 * Minecraft Iron Golem construction. The golem's right arm + fist is
 * cut out of the base sprite (see daily-golem-weapon-check/v11-arm-pilot)
 * so it can pivot at the SHOULDER while the body stays static. The
 * fist never twists away from the forearm, so the weapon always
 * looks gripped — the v9/v10 failure (weapon rotating around the
 * grip while the forearm stayed baked into the base sprite).
 *
 * The arm is cut from the existing sprite (not re-rendered), so at
 * rest body + arm is pixel-identical to the original sprite. A disc
 * around the shoulder pivot (ball joint) keeps the joint covered at
 * any swing angle. The arm differs per state (the renders vary), so
 * each state has its own body + arm pair — but the arm is shared
 * across WEAPONS (the weapon is a separate layer on the fist), so
 * Phase 2 just adds weapon names to ARM_LAYER_WEAPONS below.
 */
export const GOLEM_BODY_NOARM_URLS = {
  intact: 'sprites/golem-body-noarm-intact.webp',
  spikeLeftBroken: 'sprites/golem-body-noarm-spike-left-broken.webp',
  spikeRightBroken: 'sprites/golem-body-noarm-spike-right-broken.webp',
  coreExposed: 'sprites/golem-body-noarm-core-exposed.webp',
} as const;

export const GOLEM_ARM_RIGHT_URLS = {
  intact: 'sprites/golem-arm-right-intact.webp',
  spikeLeftBroken: 'sprites/golem-arm-right-spike-left-broken.webp',
  spikeRightBroken: 'sprites/golem-arm-right-spike-right-broken.webp',
  coreExposed: 'sprites/golem-arm-right-core-exposed.webp',
} as const;

/**
 * LEFT arm layer (v15, 8 Dec 2026: Spiked Chain / Crystal Scythe) —
 * the mirror of the right arm layer. The golem's left arm + fist is
 * cut out of the base sprite (same cut-don't-re-render method) so it
 * can pivot at the LEFT shoulder while the body stays static, and
 * the weapon in the left fist swings with it. The body layer has
 * the left arm cut out (with a static shoulder fill at the left
 * pivot, same v12 lesson) and the RIGHT arm stays baked in (static)
 * for these weapons.
 */
export const GOLEM_BODY_NOLEFTARM_URLS = {
  intact: 'sprites/golem-body-noleftarm-intact.webp',
  spikeLeftBroken: 'sprites/golem-body-noleftarm-spike-left-broken.webp',
  spikeRightBroken: 'sprites/golem-body-noleftarm-spike-right-broken.webp',
  coreExposed: 'sprites/golem-body-noleftarm-core-exposed.webp',
} as const;

export const GOLEM_ARM_LEFT_URLS = {
  intact: 'sprites/golem-arm-left-intact.webp',
  spikeLeftBroken: 'sprites/golem-arm-left-spike-left-broken.webp',
  spikeRightBroken: 'sprites/golem-arm-left-spike-right-broken.webp',
  coreExposed: 'sprites/golem-arm-left-core-exposed.webp',
} as const;

/** All arm-layer files (4 body + 4 arm), for preloading. */
export const GOLEM_ARM_LAYER_URLS = [
  ...Object.values(GOLEM_BODY_NOARM_URLS),
  ...Object.values(GOLEM_ARM_RIGHT_URLS),
] as const;

/** All left-arm-layer files (v15: 4 body + 4 arm), for preloading. */
export const GOLEM_ARM_LEFT_LAYER_URLS = [
  ...Object.values(GOLEM_BODY_NOLEFTARM_URLS),
  ...Object.values(GOLEM_ARM_LEFT_URLS),
] as const;

export type GolemArmState =
  | 'intact'
  | 'spikeLeftBroken'
  | 'spikeRightBroken'
  | 'coreExposed';

export const golemBodyUrlForState = (state: GolemArmState): string =>
  GOLEM_BODY_NOARM_URLS[state];

export const golemArmUrlForState = (state: GolemArmState): string =>
  GOLEM_ARM_RIGHT_URLS[state];

/** Left-arm body layer URL for a state (v15). */
export const golemBodyNoLeftArmUrlForState = (state: GolemArmState): string =>
  GOLEM_BODY_NOLEFTARM_URLS[state];

/** Left-arm layer URL for a state (v15). */
export const golemArmLeftUrlForState = (state: GolemArmState): string =>
  GOLEM_ARM_LEFT_URLS[state];

// Arm-layer registry lives in shared/armLayer.ts (unit-testable) and
// is re-exported here so the renderer keeps one import site.
export {
  ARM_LAYER_WEAPONS,
  LEFT_ARM_WEAPONS,
  isRightSideAnchor,
  usesArmLayer,
  usesLeftArmLayer,
} from '../../shared/armLayer';

/**
 * Shoulder pivot for the arm swing, as CSS % of the golem container.
 * Measured from golem-intact.webp (448x717): pivot (100, 300) — where
 * the arm's centreline meets the torso — so 100/448 = 22.3% left,
 * 300/717 = 41.8% top. The arm swing group rotates around this point;
 * the ball-joint disc (radius 50 sprite px) is centred on it.
 */
export const ARM_SHOULDER_PIVOT = {
  left: '22.3%',
  top: '41.8%',
} as const;

/**
 * LEFT shoulder pivot for the left-arm swing (v15), as CSS % of the
 * golem container. Mirror of the right pivot: measured from
 * golem-intact.webp (448x717), the left arm's centreline meets the
 * torso at (348, 300), so 348/448 = 77.7% left, 300/717 = 41.8%
 * top. The left arm swing group rotates around this point; the
 * ball-joint disc (radius 50 sprite px) is centred on it.
 */
export const ARM_LEFT_SHOULDER_PIVOT = {
  left: '77.7%',
  top: '41.8%',
} as const;

/**
 * Full-body golem sprite URL for each of the 12 new weapon designs
 * (5 Dec 2026). Each image is the complete golem holding that weapon,
 * so it replaces the base golem sprite while the golem is intact.
 * The Spiked Shield entry is a shield held defensively — it is a
 * shield, not an attack weapon; the render shows it that way, and
 * combat mechanics are unchanged (all weapons are cosmetic in this
 * game). Twin Crystal Swords shows both swords in one render.
 */
export const GOLEM_WEAPON_SPRITE_URLS: Record<string, string> =
  Object.fromEntries(
    Object.entries(WEAPON_SPRITE_FILES).map(([weapon, file]) => [
      weapon,
      `sprites/${file}`,
    ])
  );

/** Full-body sprite URL for a weapon, or undefined when the weapon has
 * no redesign (the base golem sprite + SVG weapon overlay is used). */
export const golemSpriteForWeapon = (
  weapon: string | null
): string | undefined =>
  weapon === null ? undefined : GOLEM_WEAPON_SPRITE_URLS[weapon];

/**
 * Transparent weapon-cutout URL for each weapon that has one (A3
 * prototype, 6 Dec 2026: Crystal Sword only). A cutout is layered
 * over the base golem sprite in EVERY state, so the weapon stays
 * pixel-identical when a spike breaks or the core is exposed.
 */
export const GOLEM_WEAPON_CUTOUT_URLS: Record<string, string> =
  Object.fromEntries(
    Object.entries(WEAPON_CUTOUT_FILES).map(([weapon, file]) => [
      weapon,
      `sprites/${file}`,
    ])
  );

/** Transparent cutout URL for a weapon, or undefined when the weapon
 * has no cutout (the other 11 weapons keep the full-body / SVG
 * behaviour). */
export const golemCutoutForWeapon = (
  weapon: string | null
): string | undefined =>
  weapon === null ? undefined : GOLEM_WEAPON_CUTOUT_URLS[weapon];

/**
 * Foreground grip-layer URL for each weapon that has one (Revision C,
 * 6 Dec 2026: Crystal Sword only). The grip layer (gripping hand +
 * wrapped handle) is layered ABOVE the cutout blade at the same
 * anchor, so the fingers visibly close over the handle.
 */
export const GOLEM_WEAPON_GRIP_URLS: Record<string, string> =
  Object.fromEntries(
    Object.entries(WEAPON_GRIP_FILES).map(([weapon, file]) => [
      weapon,
      `sprites/${file}`,
    ])
  );

/** Foreground grip-layer URL for a weapon, or undefined when the
 * weapon has no grip layer (the other 11 weapons). */
export const golemGripForWeapon = (
  weapon: string | null
): string | undefined =>
  weapon === null ? undefined : GOLEM_WEAPON_GRIP_URLS[weapon];

/**
 * Second cutout URL for a weapon that carries two weapons (Twin
 * Crystal Swords: left-hand sword). Undefined for every other weapon.
 */
export const GOLEM_WEAPON_CUTOUT_URLS_2: Record<string, string> =
  Object.fromEntries(
    Object.entries(WEAPON_CUTOUT_FILES_2).map(([weapon, file]) => [
      weapon,
      `sprites/${file}`,
    ])
  );

export const golemCutout2ForWeapon = (
  weapon: string | null
): string | undefined =>
  weapon === null ? undefined : GOLEM_WEAPON_CUTOUT_URLS_2[weapon];

/** Second grip-layer URL (Twin Crystal Swords: left-hand sword). */
export const GOLEM_WEAPON_GRIP_URLS_2: Record<string, string> =
  Object.fromEntries(
    Object.entries(WEAPON_GRIP_FILES_2).map(([weapon, file]) => [
      weapon,
      `sprites/${file}`,
    ])
  );

export const golemGrip2ForWeapon = (
  weapon: string | null
): string | undefined =>
  weapon === null ? undefined : GOLEM_WEAPON_GRIP_URLS_2[weapon];

/**
 * Static grip-layer URL for a two-handed weapon (8 Dec 2026, v14:
 * Stone Mace only). The left fist of a two-handed grip, rendered
 * static outside every rotating group at the same anchor as the
 * primary grip — so it stays glued to the static left forearm while
 * the right fist rides the arm group. Undefined for every other
 * weapon (their grips are one-handed and ride the arm).
 */
export const GOLEM_WEAPON_STATIC_GRIP_URLS: Record<string, string> =
  Object.fromEntries(
    Object.entries(WEAPON_STATIC_GRIP_FILES).map(([weapon, file]) => [
      weapon,
      `sprites/${file}`,
    ])
  );

export const golemStaticGripForWeapon = (
  weapon: string | null
): string | undefined =>
  weapon === null ? undefined : GOLEM_WEAPON_STATIC_GRIP_URLS[weapon];

/** Warm the browser cache for the given URLs (fire-and-forget). Used at
 * fight start so a spike break / core expose never flashes the SVG
 * fallback while its image downloads. The fight never waits on this. */
export const preloadSprites = (urls: readonly string[]): void => {
  for (const url of urls) {
    const img = new Image();
    img.src = url;
  }
};

/**
 * Load the given URLs and resolve when every image has loaded or
 * failed — never rejects. Used by the fight loading gate, so the
 * arena only appears once the required character assets are ready
 * (no old SVG character can flash while a sprite downloads).
 */
export const preloadSpritesAsync = (urls: readonly string[]): Promise<void> =>
  Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = url;
        })
    )
  ).then(() => undefined);

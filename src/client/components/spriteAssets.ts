// Daily Golem — Option B sprite assets.
// Files live in public/sprites/ and are copied verbatim to dist/client/
// (same pattern as public/music.mp3). They are referenced by relative
// URL — never imported into the JS bundle, so the splash entry point
// stays light and the game bundle does not grow with the art.

import { WEAPON_SPRITE_FILES } from '../../shared/daily';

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

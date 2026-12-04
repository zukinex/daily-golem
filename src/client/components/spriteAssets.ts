// Daily Golem — Option B sprite assets.
// Files live in public/sprites/ and are copied verbatim to dist/client/
// (same pattern as public/music.mp3). They are referenced by relative
// URL — never imported into the JS bundle, so the splash entry point
// stays light and the game bundle does not grow with the art.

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

/** Warm the browser cache for the given URLs (fire-and-forget). Used at
 * fight start so a spike break / core expose never flashes the SVG
 * fallback while its image downloads. The fight never waits on this. */
export const preloadSprites = (urls: readonly string[]): void => {
  for (const url of urls) {
    const img = new Image();
    img.src = url;
  }
};

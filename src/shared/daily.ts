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
 * Transparent weapon-cutout file for weapons layered over the base
 * golem sprites (A3 prototype, 6 Dec 2026: Crystal Sword only). A
 * cutout is a weapon-only transparent image, so it can be overlaid on
 * the same base sprite in every golem state (intact / spike broken /
 * core exposed) and stays pixel-identical across states. Weapons
 * without a cutout keep the previous full-body-sprite / SVG-overlay
 * behaviour. The 12 full-body renders above are kept as reference
 * and are NOT deleted.
 * Revision B (Option B, 6 Dec 2026): the Crystal Sword cutout is the
 * blade in its NATIVE pose from the approved full-body render
 * (diagonal, 37 deg from vertical, grip at the top of the blade) —
 * see GolemSprite.tsx for the overlay geometry. The v1 upright
 * cutout (golem-weapon-crystal-sword-cutout.webp) is kept as
 * reference and is NOT deleted.
 */
export const WEAPON_CUTOUT_FILES: Record<string, string> = {
  'Crystal Sword': 'golem-weapon-crystal-sword-cutout-b.webp',
  'Stone Mace': 'golem-weapon-stone-mace-cutout-b.webp',
  'Crystal Trident': 'golem-weapon-crystal-trident-cutout-b.webp',
  'Crystal Axe': 'golem-weapon-crystal-axe-cutout-b.webp',
  'Spiked Chain': 'golem-weapon-spiked-chain-cutout-b.webp',
  'Spiked Shield': 'golem-weapon-spiked-shield-cutout-b.webp',
  'Crystal Spear': 'golem-weapon-crystal-spear-cutout-b.webp',
  'Crystal Bow': 'golem-weapon-crystal-bow-cutout-b.webp',
  'Crystal Scythe': 'golem-weapon-crystal-scythe-cutout-b.webp',
  'Crystal Hammer': 'golem-weapon-crystal-hammer-cutout-b.webp',
  'Thorn Whip': 'golem-weapon-thorn-whip-cutout-b.webp',
  'Twin Crystal Swords': 'golem-weapon-twin-crystal-swords-cutout-b.webp',
};

/**
 * Foreground grip layer for a cutout weapon (Revision C, 6 Dec 2026:
 * Crystal Sword only). The cutout-b blade has no visible handle — its
 * top hides inside the base sprite's closed fist, so the sword reads
 * as pasted on. The grip layer is the gripping hand + wrapped handle
 * extracted from the approved full-body render, layered ABOVE the
 * blade (hand in front of the handle) at the same anchor, so the
 * fingers visibly close over the handle. Same anchor as the cutout,
 * different grip fraction / height because the layer's canvas is
 * taller (it extends above the blade). The sword pixels are
 * unchanged; this layer only adds the hand + handle.
 */
export const WEAPON_GRIP_FILES: Record<string, string> = {
  'Crystal Sword': 'golem-weapon-crystal-sword-cutout-c.webp',
  'Stone Mace': 'golem-weapon-stone-mace-cutout-c.webp',
  'Crystal Trident': 'golem-weapon-crystal-trident-cutout-c.webp',
  'Crystal Axe': 'golem-weapon-crystal-axe-cutout-c.webp',
  'Spiked Chain': 'golem-weapon-spiked-chain-cutout-c.webp',
  // Spiked Shield has NO grip layer (shield strapped to the forearm;
  // the fist hides behind it) — see WEAPON_CUTOUT_GEOMETRY.
  'Crystal Spear': 'golem-weapon-crystal-spear-cutout-c.webp',
  'Crystal Bow': 'golem-weapon-crystal-bow-cutout-c.webp',
  'Crystal Scythe': 'golem-weapon-crystal-scythe-cutout-c.webp',
  'Crystal Hammer': 'golem-weapon-crystal-hammer-cutout-c.webp',
  'Thorn Whip': 'golem-weapon-thorn-whip-cutout-c.webp',
  'Twin Crystal Swords': 'golem-weapon-twin-crystal-swords-cutout-c.webp',
};

/**
 * Static grip layer for a two-handed weapon (8 Dec 2026, v14: Stone
 * Mace only). The mace grip holds BOTH fists, but only the right
 * fist belongs to the articulated right arm — the left fist belongs
 * to the STATIC left forearm (baked into the body layer). When the
 * whole grip rode in the arm group (v13), the left fist rotated
 * away from the left forearm mid-swing and read as detached
 * ("stone mace lepas dari lengan"). So the grip is split: cutout-c
 * keeps the RIGHT fist only (rides the arm group), and this file
 * holds the LEFT fist only, rendered static outside every rotating
 * group at the same anchor — so the left fist stays glued to the
 * left forearm through the whole swing and the golem reads as
 * swinging one-handed with the off-hand free. Same 1232x1056 canvas
 * as cutout-c, so the anchor/geometry are identical and the rest
 * pose is pixel-identical to the unsplit grip.
 */
export const WEAPON_STATIC_GRIP_FILES: Record<string, string> = {
  'Stone Mace': 'golem-weapon-stone-mace-cutout-c2.webp',
};

/**
 * Second cutout / grip pair for a weapon that carries two weapons
 * (Twin Crystal Swords: one sword per hand). Empty until Twin is
 * wired (7 Dec 2026, 11-weapon A3 rollout). The primary pair lives
 * in WEAPON_CUTOUT_FILES / WEAPON_GRIP_FILES above.
 */
export const WEAPON_CUTOUT_FILES_2: Record<string, string> = {
  'Twin Crystal Swords': 'golem-weapon-twin-crystal-swords-cutout-b2.webp',
};

export const WEAPON_GRIP_FILES_2: Record<string, string> = {
  'Twin Crystal Swords': 'golem-weapon-twin-crystal-swords-cutout-c2.webp',
};

/**
 * Per-weapon cutout geometry (A3, 7 Dec 2026, 11-weapon rollout).
 * Each weapon's cutout + grip layers have their own anchor, rendered
 * heights, and grip-point fractions, measured from that weapon's own
 * assets — the fractions MUST fall inside the layer's opaque content
 * (see the Revision E lesson below). One geometry per weapon, plus an
 * optional second pair (Twin Crystal Swords: left-hand sword).
 *
 * Revision E lesson (7 Dec 2026): Revision C/D used a single shared
 * grip fraction (46.32%, 44.84%) for cutout-c, which points 150
 * file-px BELOW the fist — cutout-c opaque content ends at
 * y=474/1391 = 34.08% — so the fist rendered ~14 px too high and
 * the sword looked severed between handle and blade (gap ~6 px at
 * game scale). Corrected per-weapon values are measured from the
 * assets (daily-golem-weapon-check/revision-e/work/measure_grip_e.py
 * pattern); daily.test.ts asserts they stay inside the opaque
 * bounds, so this bug can never recur silently.
 */
export type WeaponPairGeometry = {
  /** Anchor: where the grip point sits, as CSS % of the container. */
  anchorLeft: string;
  anchorTop: string;
  /** Rendered height of the cutout <img>, as CSS % of the container height. */
  cutoutHeight: string;
  /** Rendered height of the grip <img>, as CSS % of the container height. Null when the weapon has no grip layer (Spiked Shield). */
  gripHeight: string | null;
  /** Grip point on the cutout, as % of the cutout's own image. */
  cutoutGripX: string;
  cutoutGripY: string;
  /** Grip point on the grip layer, as % of the grip layer's own image. Null when there is no grip layer. */
  gripGripX: string | null;
  gripGripY: string | null;
};

export type WeaponCutoutGeometry = {
  primary: WeaponPairGeometry;
  /** Second cutout/grip pair (Twin Crystal Swords: left-hand sword). */
  second?: WeaponPairGeometry;
};

export const WEAPON_CUTOUT_GEOMETRY: Record<string, WeaponCutoutGeometry> = {
  'Crystal Sword': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '53%',
      gripHeight: '84.6%',
      cutoutGripX: '26.00%',
      cutoutGripY: '11.91%',
      gripGripX: '26.62%',
      gripGripY: '23.71%',
    },
  },
  // Stone Mace (7 Dec 2026): both layers share one 1232x1056 canvas,
  // so the grip fractions and heights are identical for both. The
  // mace is two-handed — the grip layer holds BOTH fists (right =
  // anchor fist, left = mid-handle fist). Pixel scale 0.0803 (not
  // the sword's 0.0963): matching the sword scale would push the
  // head bottom ~11 px past the arena bottom at the lowest waypoint.
  'Stone Mace': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '53.6%',
      gripHeight: '53.6%',
      cutoutGripX: '7.35%',
      cutoutGripY: '17.48%',
      gripGripX: '7.35%',
      gripGripY: '17.48%',
    },
  },
  // Crystal Trident (7 Dec 2026): clean A3, same anchor and pixel
  // scale as the sword. Both layers share one 1203x852 canvas.
  // The trident is a fan (three prongs); the middle prong is nearly
  // collinear with the shaft, so it reads as one straight weapon.
  // Tip margin ~4.4 game px at the lowest waypoint.
  'Crystal Trident': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '51.84%',
      gripHeight: '51.84%',
      cutoutGripX: '12.07%',
      cutoutGripY: '16.77%',
      gripGripX: '12.07%',
      gripGripY: '16.77%',
    },
  },
  // Crystal Axe (7 Dec 2026): clean A3 with two flags — the axe head
  // AND the handle butt are clipped by the render's right frame edge
  // (blade ends in a flat vertical cut at 80.8% container width), and
  // the pixel scale is 0.0888 (matching the sword's would push the tip
  // ~7 px past the arena bottom at the lowest waypoint). Both layers
  // share one 1232x1150 canvas.
  'Crystal Axe': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '64.54%',
      gripHeight: '64.54%',
      cutoutGripX: '15.10%',
      cutoutGripY: '31.04%',
      gripGripX: '15.10%',
      gripGripY: '31.04%',
    },
  },
  // Spiked Chain (7 Dec 2026): the flail is in the golem's LEFT fist
  // (viewer's right) — the brief said right, the render shows left
  // (the viewer's-left fist is empty). Anchor is therefore the left
  // fist (74%, 65%): the base left fist spans y 55.8–73.8% (centre
  // 64.8%), and at 70% the ball tip would clip the arena. There is
  // NO handle — the fist grips a chain link directly; the grip layer
  // is the fist + the gripped link + the chain inside the fist. Both
  // layers share one grip render point (the chain axis at the fist's
  // vertical centre), expressed in each file's own frame.
  'Spiked Chain': {
    primary: {
      anchorLeft: '74%',
      anchorTop: '65%',
      cutoutHeight: '50.79%',
      gripHeight: '16.58%',
      cutoutGripX: '66.92%',
      cutoutGripY: '2.46%',
      gripGripX: '35.61%',
      gripGripY: '50.35%',
    },
  },
  // Spiked Shield (7 Dec 2026): A3 WITHOUT a grip layer — the fist
  // grips the shield handle from BEHIND the boss, so no visible
  // fist/handle exists to extract. The base sprite's right fist is
  // fully hidden behind the shield (100% coverage in the composite).
  // Anchor is the shield centre (central purple crystal) on the base
  // sprite's right fist (23%, 68%). Height 62% is the MAXIMUM that
  // keeps the top spike below the spike-button bottom (34%): true
  // render scale would be ~79–81%. The render crops the shield's
  // left ~34% out of frame, so the cutout's left edge is a straight
  // vertical frame cut (feathered + darkened).
  'Spiked Shield': {
    primary: {
      anchorLeft: '23%',
      anchorTop: '68%',
      cutoutHeight: '62%',
      gripHeight: null,
      cutoutGripX: '20.54%',
      cutoutGripY: '51.09%',
      gripGripX: null,
      gripGripY: null,
    },
  },
  // Crystal Spear (7 Dec 2026): two-scale variant (V2, recommended).
  // The spear is ~106% of the golem's body height in the render, so
  // at the sword's pixel scale it cannot fit between the spike
  // buttons and the arena bottom. The cutout renders at 0.055 game
  // px/file px (spearhead tip at container y 35.7%, butt at 91.1%);
  // the grip layer renders at the sword scale 0.09632 so the fist is
  // golem-sized. Both layers share one 400x1610 canvas and one grip
  // point, so they stay aligned; the grip layer's bigger fist fully
  // covers the smaller fist inside the cutout. Base-fist coverage is
  // only 30% (V3 alternate: 50% but off-pattern) — see the report.
  'Crystal Spear': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '55.94%',
      gripHeight: '97.96%',
      cutoutGripX: '64.88%',
      cutoutGripY: '61.96%',
      gripGripX: '64.88%',
      gripGripY: '61.96%',
    },
  },
  // Crystal Bow (7 Dec 2026): bow + grip are clean A3, but the
  // string/arrow assembly is not — the render is a two-hand draw pose
  // and the base sprite's left hand does not draw a string, so the
  // nock + fletching float mid-torso with no draw hand (see report).
  // The string is sub-pixel at game scale and effectively invisible;
  // the arrow (bright gold shaft) is the visible part. The cutout-b
  // grip point sits ON the handle axis through the fist (transparent
  // at the exact point in cutout-b — the fist occludes the handle
  // there — but inside the opaque bounding box, and opaque in
  // cutout-c where the fist is). Height 60% is forced by the
  // spike-button clearance (true scale ~107% would cover the buttons).
  'Crystal Bow': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '60%',
      gripHeight: '60%',
      cutoutGripX: '18.35%',
      cutoutGripY: '54.05%',
      gripGripX: '18.29%',
      gripGripY: '54.05%',
    },
  },
  // Crystal Scythe (7 Dec 2026): blade scaled x0.30 about the socket
  // (same art, no new render — Stability AI credits exhausted). The
  // blade now covers ~14% of the RIGHT spike's visible pixels and
  // ~16% of the right spike button rect (was ~46% / ~44%). The spike
  // stays clickable (pointer-events-none). Grip clean (41 px overlap,
  // no gap). The scythe is in the golem's LEFT fist, so the anchor is
  // the mirror (82%, 70%). ACCEPTED by the user 7 Dec 2026.
  'Crystal Scythe': {
    primary: {
      anchorLeft: '82%',
      anchorTop: '70%',
      cutoutHeight: '109.54%',
      gripHeight: '26.17%',
      cutoutGripX: '78.16%',
      cutoutGripY: '64.33%',
      gripGripX: '37.08%',
      gripGripY: '41.40%',
    },
  },
  // Crystal Hammer (7 Dec 2026): clean A3 with ONE measured
  // deviation — the anchor is (24%, 66%), NOT the sword's (18%,
  // 70%). The hammer's grip point sits on the handle axis, 57 render
  // px right of the grip fist's centre, so at the sword's anchor the
  // fist lands 12 game px left of the base fist and covers only 21%
  // of it. At (24%, 66%) the grip fist covers 75% of the base fist /
  // 93% of the knuckles, and the lowest-waypoint clearance improves
  // from ~8 px to ~14 px. Both layers share one 800x1136 canvas.
  // The anchor change moves only the weapon layers, not the hitboxes
  // (spike click zones are separate DOM elements on the base sprite).
  'Crystal Hammer': {
    primary: {
      anchorLeft: '24%',
      anchorTop: '66%',
      cutoutHeight: '69.13%',
      gripHeight: '69.13%',
      cutoutGripX: '30.89%',
      cutoutGripY: '36.93%',
      gripGripX: '30.89%',
      gripGripY: '36.93%',
    },
  },
  // Thorn Whip (7 Dec 2026): the whip's handle extends on BOTH sides
  // of the fist, so cutout-b carries the lash + collar only (down to
  // the fist top, render y 661) and cutout-c carries the fist +
  // collar + lower handle + spiked butt (render y 555–1017) — the
  // sword's own division (business end in cutout-b, handle in
  // cutout-c). The cutout-b grip point is at the collar bottom / fist
  // top edge, NOT the fist centre: the fist-centre point is
  // transparent in cutout-b (the Revision D bug) and grazes the right
  // spike button. Scale is the sword's exact pixel scale (0.09633).
  // The loop encircles the shoulders/chest with the head poking above
  // it (pose change vs the render, where the loop arches over the
  // head); the far end hangs free, NOT held in the left hand.
  'Thorn Whip': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '44.17%',
      gripHeight: '28.24%',
      cutoutGripX: '11.20%',
      cutoutGripY: '83.88%',
      gripGripX: '34.64%',
      gripGripY: '41.88%',
    },
  },
  // Twin Crystal Swords (7 Dec 2026): TWO swords, two pairs — neither
  // dropped. The right-hand (down) sword points DOWN-RIGHT like the
  // Crystal Sword (guard → tip 47° from vertical); the left-hand (up)
  // sword points UP with its hilt at the bottom. The down pair is at
  // true scale (41.75% both layers, one 900x686 canvas). The up pair
  // is MIXED SCALE by design: the grip layer (fist+handle) at true
  // scale 82.16% so the fist matches the base sprite's left fist,
  // the blade layer at 70.0% (85% of true) so the tip clears the head
  // and spike buttons — true-scale blade was built and REJECTED (tip
  // grazes the jaw and puts 86 px inside the right spike-button box).
  // At 70.0% the tip sits in empty space left of the right button
  // (0 px alpha>128 inside it). Both pairs share their own canvas
  // and grip point per file frame.
  'Twin Crystal Swords': {
    primary: {
      anchorLeft: '18%',
      anchorTop: '70%',
      cutoutHeight: '41.75%',
      gripHeight: '41.75%',
      cutoutGripX: '31.49%',
      cutoutGripY: '34.11%',
      gripGripX: '23.97%',
      gripGripY: '24.94%',
    },
    second: {
      anchorLeft: '82%',
      anchorTop: '70%',
      cutoutHeight: '70.0%',
      gripHeight: '82.16%',
      cutoutGripX: '70.44%',
      cutoutGripY: '56.44%',
      gripGripX: '83.83%',
      gripGripY: '68.71%',
    },
  },
};

/** Geometry for a weapon's cutout layers; defaults to the Crystal Sword geometry when the weapon has none (never happens for a cutout weapon). */
export const geometryForWeapon = (
  weapon: string | null
): WeaponCutoutGeometry =>
  (weapon === null ? undefined : WEAPON_CUTOUT_GEOMETRY[weapon]) ??
  WEAPON_CUTOUT_GEOMETRY['Crystal Sword']!;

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

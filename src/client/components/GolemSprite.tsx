// Daily Golem — Option B golem renderer: a static 3D sprite with the
// SVG kept as fallback. The sprite only replaces the art; all combat
// state, hitboxes and animation triggers live in game.tsx and are
// unchanged.
//
// The 4 golem states share one crop box (448x717), so the body never
// moves when the state swaps — the <img> always fills the same box
// with object-contain. The WeaponShape SVG overlay stays: weapons were
// deliberately not sprited (20 named weapons, 11 shapes), and the
// overlay sits at the same fist anchor as the SVG (x 76%, y 70%).

import { useEffect, useState } from 'react';
import { GolemSvg, WeaponShape } from './GolemSvg';
import type { GolemSvgProps, GolemVisualState } from './GolemSvg';
import { SPRITE_URLS, golemSpriteForWeapon } from './spriteAssets';

export type GolemSpriteProps = GolemSvgProps;

/**
 * Option B scale-up (4 Dec 2026): the sprite renders ~108px wide in its
 * 161px container (tall 448x717 portrait in a 200/215 box); the user
 * wants ~150-160px. A uniform scale is capped at 1.10 by the fixed spike
 * targets: the two large spikes span 49.9px vertically vs the 55.5px
 * target height, so 1.11 already fills the targets exactly (measured
 * from the sprite: left spike image x 0-18% y 9-31%, right spike image
 * x 75.9-92.9% y 2.2-24.8%). translate recentres the scaled spikes in
 * their targets (tx -4.0px, ty -0.43px at the 448px arena reference).
 * Applied to the visual elements only (img + weapon wrapper); the
 * container, hitboxes, waypoints and combat are untouched.
 */
const GOLEM_SPRITE_TRANSFORM = 'translate(-2.48%, -0.25%) scale(1.1)';
const GOLEM_SPRITE_TRANSFORM_ORIGIN = '0 0';

const spriteForState = (props: GolemSvgProps): string => {
  if (props.coreExposed) return SPRITE_URLS.golemCoreExposed;
  if (props.spikeLeftBroken) return SPRITE_URLS.golemSpikeLeftBroken;
  if (props.spikeRightBroken) return SPRITE_URLS.golemSpikeRightBroken;
  // Intact: the 12 new weapon designs are full-body renders (golem +
  // weapon baked in), so the weapon's sprite replaces the base golem
  // sprite. Spike-broken / core-exposed states have no weapon renders,
  // so they keep the base state sprites (below) + the SVG weapon
  // overlay, which already handles all 12 weapon names.
  return golemSpriteForWeapon(props.weapon) ?? SPRITE_URLS.golemIntact;
};

/** True when the src is one of the 12 weapon full-body renders — the
 * weapon is baked into the image, so the SVG weapon overlay must NOT
 * be drawn on top of it (it would double the weapon). */
const isWeaponSprite = (src: string): boolean =>
  src.startsWith('sprites/golem-weapon-');

/** Visual-state treatment, mirroring the classes GolemSvg applies to
 * its <svg> (dead / gone / hit / telegraph / idle). */
const stateClass = (visualState: GolemVisualState): string => {
  switch (visualState) {
    case 'dead':
      return 'opacity-50 grayscale';
    case 'gone':
      return 'opacity-25';
    case 'hit':
      return 'brightness-150';
    case 'telegraph':
      return 'drop-shadow-[0_0_18px_rgba(239,68,68,0.9)] animate-pulse';
    default:
      return 'drop-shadow-[0_0_10px_rgba(0,0,0,0.45)]';
  }
};

export const GolemSprite = (props: GolemSvgProps) => {
  const src = spriteForState(props);
  const [loadedSrcs, setLoadedSrcs] = useState<ReadonlySet<string>>(new Set());
  const [failedSrcs, setFailedSrcs] = useState<ReadonlySet<string>>(new Set());
  // Src actually on screen. A state change (spike break / core expose)
  // keeps the PREVIOUS sprite visible until the new one has loaded, so
  // the SVG fallback (the old character) never flashes mid-fight. The
  // SVG only ever shows when a sprite has failed for good — never
  // while loading (5 Dec 2026: it showed for seconds at game start
  // on a slow connection). Sprites are preloaded from the lobby and
  // the splash, so the first sprite is normally cached already.
  const [shownSrc, setShownSrc] = useState<string | null>(null);

  useEffect(() => {
    if (failedSrcs.has(src) || loadedSrcs.has(src)) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setLoadedSrcs((prev) => new Set(prev).add(src));
      setShownSrc(src);
    };
    img.onerror = () => {
      if (cancelled) return;
      setFailedSrcs((prev) => new Set(prev).add(src));
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, loadedSrcs, failedSrcs]);

  const failed = failedSrcs.has(src);

  // Image failed for good: stay on the SVG for this state. Other states
  // still try their own sprite.
  if (failed) {
    return <GolemSvg {...props} />;
  }

  // The src on screen: the new sprite once it is loaded, else the
  // previous sprite (never the SVG mid-fight, never blank after the
  // first paint). Derived during render so no effect sets state
  // synchronously.
  const displaySrc = loadedSrcs.has(src) ? src : shownSrc;

  return (
    <div className="relative h-full w-full">
      {/* While the first sprite is still loading, render nothing —
        the old SVG character must NOT show at game start (5 Dec 2026
        phone playtest: it showed for seconds on 4G while the sprite
        downloaded). Sprites are preloaded from the lobby/splash, so
        this gap is brief; on permanent failure the early return above
        shows the SVG instead. */}
      {displaySrc !== null && (
        <img
          src={displaySrc}
          alt="Golem"
          draggable={false}
          style={{
            transform: GOLEM_SPRITE_TRANSFORM,
            transformOrigin: GOLEM_SPRITE_TRANSFORM_ORIGIN,
          }}
          className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${stateClass(props.visualState)} ${
            // Core exposed: the dark rock body loses its bright purple
            // spikes, so it reads as a shadow against the dark arena.
            // A small brightness lift keeps it readable in that state.
            props.coreExposed ? 'brightness-125' : ''
          }`}
        />
      )}
      {/* Weapon overlay at the right fist — same anchor as the SVG
       * (x 76%, y 70% of the container). Hidden while the SVG fallback
       * shows, because the fallback draws its own weapon, AND hidden
       * while a weapon full-body sprite is on screen, because that
       * render already has the weapon baked in (drawing the overlay
       * would double it). The wrapper carries the same sprite transform
       * so the weapon stays gripped on the fist after the scale-up
       * (the fist moves with the img). */}
      {props.weapon && displaySrc !== null && !isWeaponSprite(displaySrc) && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            transform: GOLEM_SPRITE_TRANSFORM,
            transformOrigin: GOLEM_SPRITE_TRANSFORM_ORIGIN,
          }}
          aria-hidden="true"
        >
          <svg
            viewBox="-40 -100 80 100"
            className="pointer-events-none absolute"
            style={{
              left: '76%',
              top: '70%',
              width: '40%',
              aspectRatio: '80 / 100',
              transform: 'translate(-50%, -100%)',
            }}
            aria-hidden="true"
          >
            <g transform="rotate(-28)">
              <WeaponShape weapon={props.weapon} />
            </g>
          </svg>
        </div>
      )}
    </div>
  );
};

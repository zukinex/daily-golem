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

import { useState } from 'react';
import { GolemSvg, WeaponShape } from './GolemSvg';
import type { GolemSvgProps, GolemVisualState } from './GolemSvg';
import { SPRITE_URLS } from './spriteAssets';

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
  return SPRITE_URLS.golemIntact;
};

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
  // Per-src load state: a src swap must not inherit the previous src's
  // status (a cached image still fires onLoad after mount, so the SVG
  // underneath covers at most one frame).
  const [loadedSrcs, setLoadedSrcs] = useState<ReadonlySet<string>>(new Set());
  const [failedSrcs, setFailedSrcs] = useState<ReadonlySet<string>>(new Set());
  const loaded = loadedSrcs.has(src);
  const failed = failedSrcs.has(src);

  // Image failed for good: stay on the SVG for this state. Other states
  // still try their own sprite.
  if (failed) {
    return <GolemSvg {...props} />;
  }

  return (
    <div className="relative h-full w-full">
      {/* SVG underneath until the sprite loads — never a blank arena. */}
      {!loaded && (
        <div className="absolute inset-0">
          <GolemSvg {...props} />
        </div>
      )}
      <img
        key={src}
        src={src}
        alt="Golem"
        draggable={false}
        onLoad={() =>
          setLoadedSrcs((prev) => new Set(prev).add(src))
        }
        onError={() =>
          setFailedSrcs((prev) => new Set(prev).add(src))
        }
        style={{
          transform: GOLEM_SPRITE_TRANSFORM,
          transformOrigin: GOLEM_SPRITE_TRANSFORM_ORIGIN,
        }}
        className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${stateClass(props.visualState)} ${
          loaded ? '' : 'invisible'
        }`}
      />
      {/* Weapon overlay at the right fist — same anchor as the SVG
       * (x 76%, y 70% of the container). Hidden while the SVG fallback
       * shows, because the fallback draws its own weapon. The wrapper
       * carries the same sprite transform so the weapon stays gripped
       * on the fist after the scale-up (the fist moves with the img). */}
      {props.weapon && loaded && (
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

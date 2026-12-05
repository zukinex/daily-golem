// Daily Golem — Option B player renderer: a static 3D sprite with the
// SVG kept as fallback. The sprite replaces the body + sword (both are
// baked into the render); the slash trail stays an SVG overlay (same
// arc as PlayerSvg) and the lunge / dodge / idle transforms still run
// on the wrappers in game.tsx.
//
// The sword itself cannot rotate on its own pivot in a static render,
// so the swing reads through the lunge + trail + a small whole-sprite
// chop (sprite-chop keyframes in index.css). The sword-swing keyframes
// are unchanged and still drive the SVG fallback.

import { useState } from 'react';
import { PlayerSvg } from './PlayerSvg';
import type { PlayerSvgProps } from './PlayerSvg';
import { SPRITE_URLS } from './spriteAssets';

const SLASH_TRAIL_D = 'M24 34 Q50 6 78 30';

export const PlayerSprite = ({ swingKey, swinging, heavy }: PlayerSvgProps) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Image failed for good: stay on the SVG for the rest of the fight.
  if (failed) {
    return <PlayerSvg swingKey={swingKey} swinging={swinging} heavy={heavy} />;
  }

  const chopClass = swinging
    ? heavy
      ? 'sprite-chop-heavy'
      : 'sprite-chop'
    : undefined;

  return (
    <div className="relative h-full w-full">
      {/* While the sprite is still loading, render nothing — the old
        SVG player must NOT show at game start (5 Dec 2026: it showed
        for seconds on a slow connection, same flash the golem had
        before its own fix). The SVG only ever shows on permanent
        failure (the early return above). The fight loading gate
        preloads this sprite, so the gap is normally nil. */}
      <div
        key={swinging ? swingKey : 'idle'}
        className={`absolute inset-0 ${chopClass ?? ''}`}
      >
        <img
          src={SPRITE_URLS.playerIdle}
          alt="You"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`pointer-events-none h-full w-full object-contain ${
            loaded ? '' : 'invisible'
          }`}
        />
      </div>
      {/* Slash trail — same SVG arc as PlayerSvg, mounted per swing. */}
      {swinging && (
        <svg
          key={`trail-${swingKey}`}
          viewBox="0 0 80 100"
          preserveAspectRatio="none"
          className="slash-trail pointer-events-none absolute inset-0 h-full w-full"
          style={{ transformBox: 'view-box', transformOrigin: '52px 28px' }}
          aria-hidden="true"
        >
          <path
            d={SLASH_TRAIL_D}
            fill="none"
            stroke="#7dd3fc"
            strokeWidth={6}
            strokeLinecap="round"
            opacity={0.9}
          />
          <path
            d={SLASH_TRAIL_D}
            fill="none"
            stroke="#e0f2fe"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      )}
    </div>
  );
};

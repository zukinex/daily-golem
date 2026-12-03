// Daily Golem — player avatar: an original anime-style hooded fighter
// (dark robe, teal trim, glowing blue eyes, spiky hair, crystal sword).
// Flat vector SVG, drawn to match the approved concept art. The sword
// lives in its own <g> so the client can swing it, and the slash trail
// is a separate keyed group that fades out after each attack.

export type PlayerSvgProps = {
  /** Incremented on every attack — remounts the sword + trail so the
   * swing animation restarts. */
  swingKey: number;
  /** True once the first attack has happened (set on every attack). */
  swinging: boolean;
  /** Heavy attacks swing wider and slower. */
  heavy: boolean;
};

const CRYSTAL = '#7dd3fc';
const CRYSTAL_DARK = '#38bdf8';
const CRYSTAL_LIGHT = '#e0f2fe';
const ROBE = '#1f2937';
const ROBE_DARK = '#111827';
const TEAL = '#2dd4bf';
const EYE = '#67e8f9';

export const PlayerSvg = ({ swingKey, swinging, heavy }: PlayerSvgProps) => {
  const swordClass = swinging
    ? heavy
      ? 'sword-swing-heavy'
      : 'sword-swing'
    : undefined;
  const swordKey = swinging ? swingKey : 'idle';
  return (
    <svg
      viewBox="0 0 80 100"
      className="h-full w-full"
      role="img"
      aria-label="Kamu"
    >
      <g className="player-idle">
        {/* robe */}
        <path
          d="M40 36 L29 48 L22 86 Q40 95 58 86 L51 48 Z"
          fill={ROBE}
          stroke={ROBE_DARK}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {/* robe hem trim */}
        <path
          d="M24 82 Q40 90 56 82"
          fill="none"
          stroke={TEAL}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <polygon points="40,84 44,88 40,92 36,88" fill={TEAL} />
        {/* belt / sash */}
        <path
          d="M27 58 L53 58 L54 63 L26 63 Z"
          fill={TEAL}
          opacity={0.85}
        />
        {/* boots */}
        <polygon
          points="28,88 36,88 35,96 27,96"
          fill={ROBE_DARK}
          stroke={TEAL}
          strokeWidth={1}
        />
        <polygon
          points="44,88 52,88 53,96 45,96"
          fill={ROBE_DARK}
          stroke={TEAL}
          strokeWidth={1}
        />
        {/* hood */}
        <path
          d="M40 4 C28 8 21 20 23 32 C24 40 31 46 40 46 C49 46 56 40 57 32 C59 20 52 8 40 4 Z"
          fill={ROBE}
          stroke={ROBE_DARK}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {/* face shadow */}
        <ellipse cx={40} cy={30} rx={11} ry={13} fill="#050505" />
        {/* hood trim + diamond */}
        <path
          d="M30 14 Q40 8 50 14"
          fill="none"
          stroke={TEAL}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <polygon points="40,5 44,10 40,15 36,10" fill={TEAL} />
        {/* spiky hair tuft peeking from under the hood */}
        <polygon
          points="44,14 54,4 51,13 59,8 53,17 57,15 47,21"
          fill="#334155"
          stroke="#1e293b"
          strokeWidth={1}
          strokeLinejoin="round"
        />
        {/* glowing eyes (slanted, determined) */}
        <polygon points="33,25 41,23 40,29 33,30" fill={EYE} opacity={0.3} />
        <polygon points="47,25 39,23 40,29 47,30" fill={EYE} opacity={0.3} />
        <polygon points="31,26 38,24 37,29 30,30" fill={EYE} />
        <polygon points="49,26 42,24 43,29 50,30" fill={EYE} />
        {/* arm reaching to the sword */}
        <path
          d="M48 50 L58 54 L56 62 L46 57 Z"
          fill={ROBE}
          stroke={ROBE_DARK}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        {/* crystal sword (own group so it can swing around the hand) */}
        <g
          key={swordKey}
          className={swordClass}
          style={{ transformBox: 'view-box', transformOrigin: '58px 54px' }}
        >
          <polygon
            points="54,54 60,18 67,8 74,20 64,54"
            fill={CRYSTAL_DARK}
            opacity={0.3}
          />
          <polygon
            points="56,54 62,20 68,10 74,22 64,54"
            fill={CRYSTAL}
            stroke={CRYSTAL_DARK}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <polygon
            points="62,20 68,10 70,20 64,50"
            fill={CRYSTAL_LIGHT}
            opacity={0.85}
          />
          <polygon
            points="52,52 58,47 64,52 58,57"
            fill="#155e75"
            stroke="#164e63"
            strokeWidth={1}
          />
          <polygon points="55,54 61,54 60,62 56,62" fill="#44403c" />
          <circle cx={58} cy={54} r={3.5} fill={ROBE_DARK} stroke={TEAL} strokeWidth={1} />
        </g>
      </g>
      {/* slash trail — only mounted during a swing, fades out */}
      {swinging && (
        <g
          key={`trail-${swingKey}`}
          className="slash-trail"
          style={{ transformBox: 'view-box', transformOrigin: '52px 28px' }}
        >
          <path
            d="M24 34 Q50 6 78 30"
            fill="none"
            stroke={CRYSTAL}
            strokeWidth={6}
            strokeLinecap="round"
            opacity={0.9}
          />
          <path
            d="M24 34 Q50 6 78 30"
            fill="none"
            stroke={CRYSTAL_LIGHT}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <polygon
            points="28,28 30,32 34,32 30,35 29,39 27,35 23,34 27,31"
            fill={CRYSTAL_LIGHT}
          />
          <polygon
            points="72,24 74,28 78,28 74,31 73,35 71,31 67,30 71,27"
            fill={CRYSTAL_LIGHT}
          />
        </g>
      )}
    </svg>
  );
};

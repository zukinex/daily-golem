// Daily Golem — SVG golem, drawn from shapes (NOT boxy Decentraland
// primitives). Simplified on purpose so the game can change parts live:
// shoulder spikes break, the gold core hides until both spikes are gone,
// the weapon changes with the daily set.
//
// Visual reference: the approved scarier concept — angular jagged rock,
// glowing lava cracks, angry slanted red eyes, jagged lava maw, huge
// sharp crystal shoulder spikes, small stone horns. No more "jin buncit".

export type GolemVisualState = 'idle' | 'telegraph' | 'hit' | 'gone' | 'dead';

export type GolemSvgProps = {
  /** Element glow colour (gold core halo when exposed). */
  elementGlow: string;
  /** Weapon the golem carries today, or null on easy days (bare fists). */
  weapon: string | null;
  spikeLeftBroken: boolean;
  spikeRightBroken: boolean;
  coreExposed: boolean;
  visualState: GolemVisualState;
};

const STONE = '#78716c';
const STONE_DARK = '#57534e';
const STONE_LIGHT = '#a8a29e';
const STONE_EDGE = '#292524';
const CRYSTAL = '#22d3ee';
const CRYSTAL_LIGHT = '#a5f3fc';
const CRYSTAL_DARK = '#0891b2';
const LAVA = '#f97316';
const LAVA_HOT = '#fdba74';
const LAVA_DEEP = '#ea580c';
const EYE_RED = '#ef4444';

/** Weapon accent colour from its name (element-flavoured). */
const weaponColor = (weapon: string): string => {
  if (weapon.includes('Crystal')) return CRYSTAL;
  if (weapon.includes('Fire') || weapon.includes('Lava')) return '#f97316';
  if (weapon.includes('Ice')) return '#7dd3fc';
  if (weapon.includes('Lightning')) return '#facc15';
  return '#d6d3d1';
};

/** Simplified weapon shape, drawn upward from the golem's right fist.
 * Exported so GolemSprite can reuse it as an overlay over the sprite. */
export const WeaponShape = ({ weapon }: { weapon: string }) => {
  const fill = weaponColor(weapon);
  const stroke = '#44403c';
  const props = { fill, stroke, strokeWidth: 2, strokeLinejoin: 'round' as const };
  if (weapon.includes('Hammer')) {
    return (
      <g>
        <rect x={-4} y={-78} width={8} height={78} rx={3} {...props} />
        <rect x={-22} y={-96} width={44} height={22} rx={5} {...props} />
      </g>
    );
  }
  if (weapon.includes('Twin')) {
    return (
      <g>
        <polygon points="0,-96 10,-58 -2,-52" {...props} />
        <polygon points="0,-96 -10,-58 2,-52" {...props} transform="rotate(24 0 -52)" />
        <rect x={-8} y={-56} width={16} height={6} rx={2} {...props} />
      </g>
    );
  }
  if (weapon.includes('Sword') || weapon.includes('Saw')) {
    return (
      <g>
        <polygon points="0,-96 9,-58 -9,-58" {...props} />
        <rect x={-11} y={-60} width={22} height={7} rx={2} {...props} />
        <rect x={-4} y={-54} width={8} height={16} rx={3} {...props} />
      </g>
    );
  }
  if (weapon.includes('Axe')) {
    return (
      <g>
        {/* Wooden handle — brown, so it reads as a haft, not a flagpole. */}
        <rect
          x={-5}
          y={-82}
          width={10}
          height={82}
          rx={4}
          fill="#92400e"
          stroke="#44403c"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {/* Axe head: a curved fan blade flaring right from the haft,
          with a convex cutting edge — not a flat quad (5 Dec 2026
          phone playtest: the flat blade read as a kid's flag). */}
        <path
          d="M 5 -86 Q 32 -92 42 -74 Q 46 -58 36 -48 Q 18 -50 5 -58 Z"
          {...props}
        />
        {/* Cutting-edge highlight along the outer curve. */}
        <path
          d="M 34 -86 Q 42 -74 40 -60"
          fill="none"
          stroke="#fafaf9"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (weapon.includes('Spear') || weapon.includes('Trident')) {
    return (
      <g>
        <rect x={-3} y={-78} width={6} height={78} rx={3} {...props} />
        <polygon points="0,-98 8,-76 -8,-76" {...props} />
        {weapon.includes('Trident') && (
          <>
            <polygon points="-14,-92 -7,-72 -12,-70" {...props} />
            <polygon points="14,-92 7,-72 12,-70" {...props} />
          </>
        )}
      </g>
    );
  }
  if (weapon.includes('Scythe')) {
    return (
      <g>
        <rect x={-4} y={-78} width={8} height={78} rx={3} {...props} />
        <path d="M 0 -78 Q 34 -84 40 -52 Q 22 -66 2 -64 Z" {...props} />
      </g>
    );
  }
  if (weapon.includes('Chain')) {
    return (
      <g>
        <circle cx={-6} cy={-70} r={6} fill="none" stroke={stroke} strokeWidth={2} />
        <circle cx={6} cy={-58} r={6} fill="none" stroke={stroke} strokeWidth={2} />
        <circle cx={-4} cy={-44} r={6} fill="none" stroke={stroke} strokeWidth={2} />
        <circle cx={8} cy={-30} r={11} {...props} />
        <polygon points="8,-44 12,-34 4,-34" {...props} />
      </g>
    );
  }
  if (weapon.includes('Whip')) {
    return (
      <path
        d="M 0 0 Q 26 -30 12 -62 Q 30 -72 38 -92"
        fill="none"
        stroke={fill}
        strokeWidth={5}
        strokeLinecap="round"
      />
    );
  }
  if (weapon.includes('Shield')) {
    return (
      <path d="M 0 -92 L 26 -80 L 22 -40 Q 12 -18 0 -12 Q -12 -18 -22 -40 L -26 -80 Z" {...props} />
    );
  }
  if (weapon.includes('Bow')) {
    return (
      <g>
        <path d="M 0 -96 Q 40 -48 0 0" fill="none" stroke={fill} strokeWidth={5} strokeLinecap="round" />
        <line x1={0} y1={-96} x2={0} y2={0} stroke={stroke} strokeWidth={2} />
      </g>
    );
  }
  // Mace / Club / Staff — default fallback.
  return (
    <g>
      <rect x={-7} y={-86} width={14} height={86} rx={7} {...props} />
      <circle cx={0} cy={-88} r={11} {...props} />
    </g>
  );
};

/** One glowing lava crack: dark ember edge, lava body, hot core line. */
const LavaCrack = ({ d }: { d: string }) => (
  <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke={LAVA_DEEP} strokeWidth={5} />
    <path d={d} stroke={LAVA} strokeWidth={3} />
    <path d={d} stroke={LAVA_HOT} strokeWidth={1.5} />
  </g>
);

/** One shoulder crystal spike — bigger and sharper than before
 * (broken = short dark stub). */
const Spike = ({ broken, flip }: { broken: boolean; flip: boolean }) => {
  if (broken) {
    return (
      <polygon
        points={flip ? '152,96 146,74 160,78' : '48,96 54,74 40,78'}
        fill={STONE_DARK}
        stroke={STONE_EDGE}
        strokeWidth={2}
      />
    );
  }
  return (
    <g>
      <polygon
        points={flip ? '154,96 174,12 132,68' : '46,96 26,12 68,68'}
        fill={CRYSTAL}
        stroke="#0e7490"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <polygon
        points={flip ? '154,96 174,12 150,62' : '46,96 26,12 50,62'}
        fill={CRYSTAL_LIGHT}
        opacity={0.85}
      />
      <polygon
        points={flip ? '154,96 132,68 146,90' : '46,96 68,68 54,90'}
        fill={CRYSTAL_DARK}
        opacity={0.55}
      />
    </g>
  );
};

export const GolemSvg = ({
  elementGlow,
  weapon,
  spikeLeftBroken,
  spikeRightBroken,
  coreExposed,
  visualState,
}: GolemSvgProps) => {
  const dim = visualState === 'dead' ? 'opacity-50 grayscale' : visualState === 'gone' ? 'opacity-25' : '';
  const flash = visualState === 'hit' ? 'brightness-150' : '';
  const ring =
    visualState === 'telegraph'
      ? 'drop-shadow-[0_0_18px_rgba(239,68,68,0.9)] animate-pulse'
      : 'drop-shadow-[0_0_10px_rgba(0,0,0,0.45)]';
  return (
    <svg
      viewBox="0 0 200 215"
      className={`h-full w-full ${dim} ${flash} ${ring}`}
      role="img"
      aria-label="Golem"
    >
      <defs>
        <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="55%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </radialGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx={100} cy={206} rx={56} ry={8} fill="#000" opacity={0.35} />

      {/* legs — angular slabs */}
      <polygon points="64,166 94,166 92,202 68,202" fill={STONE_DARK} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <polygon points="106,166 136,166 132,202 108,202" fill={STONE_DARK} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <polygon points="64,198 96,198 94,208 66,208" fill="#44403c" stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <polygon points="104,198 136,198 134,208 106,208" fill="#44403c" stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <LavaCrack d="M72 174 L79 184 L73 192" />

      {/* left arm + fist */}
      <polygon points="36,98 64,94 60,150 38,156" fill={STONE} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <polygon points="34,150 62,148 60,172 36,174" fill={STONE_DARK} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <LavaCrack d="M46 110 L52 124 L46 136" />

      {/* right arm + fist (holds the weapon) */}
      <polygon points="164,98 136,94 140,150 162,156" fill={STONE} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <polygon points="166,150 138,148 140,172 164,174" fill={STONE_DARK} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      {weapon && (
        <g transform="translate(152 150) rotate(-28)">
          <WeaponShape weapon={weapon} />
        </g>
      )}

      {/* torso — faceted chest plate */}
      <polygon points="60,88 140,88 152,128 144,180 56,180 48,128" fill={STONE} stroke={STONE_EDGE} strokeWidth={2.5} strokeLinejoin="round" />
      <polygon points="60,88 86,88 78,128 50,128" fill={STONE_LIGHT} opacity={0.45} />
      <polygon points="140,88 152,128 144,180 120,180 128,128" fill={STONE_DARK} opacity={0.6} />
      <LavaCrack d="M76 106 L92 126 L84 146 L98 162" />
      <LavaCrack d="M130 108 L118 128 L128 148" />
      <LavaCrack d="M104 168 L112 176" />

      {/* gold core: stone plate while hidden, glowing core once exposed */}
      {coreExposed ? (
        <g>
          <circle cx={100} cy={140} r={24} fill={elementGlow} opacity={0.35} />
          <circle cx={100} cy={140} r={16} fill="url(#coreGlow)" stroke="#92400e" strokeWidth={2} />
          <circle cx={95} cy={135} r={4} fill="#fef3c7" />
        </g>
      ) : (
        <g>
          <circle cx={100} cy={140} r={15} fill={STONE_DARK} stroke={STONE_EDGE} strokeWidth={2} />
          <path d="M 92 132 l 8 8 l -4 8" fill="none" stroke={STONE_EDGE} strokeWidth={2} strokeLinecap="round" />
        </g>
      )}

      {/* shoulder spikes */}
      <Spike broken={spikeLeftBroken} flip={false} />
      <Spike broken={spikeRightBroken} flip />

      {/* head — angular, wide jaw, brow ridge */}
      <polygon points="72,56 77,38 95,30 123,38 128,56 121,92 79,92" fill={STONE} stroke={STONE_EDGE} strokeWidth={2.5} strokeLinejoin="round" />
      {/* stone horns */}
      <polygon points="79,40 73,24 89,34" fill={STONE_DARK} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      <polygon points="121,40 127,24 111,34" fill={STONE_DARK} stroke={STONE_EDGE} strokeWidth={2} strokeLinejoin="round" />
      {/* brow ridge */}
      <path d="M80 56 L97 52 L103 52 L120 56" fill="none" stroke={STONE_EDGE} strokeWidth={2.5} strokeLinecap="round" />
      {/* angry slanted red eyes (glow halo + hot core) */}
      <polygon points="82,60 100,56 99,68 84,70" fill={EYE_RED} opacity={0.3} />
      <polygon points="118,60 100,56 101,68 116,70" fill={EYE_RED} opacity={0.3} />
      <polygon points="84,60 98,58 97,67 85,68" fill={EYE_RED} />
      <polygon points="116,60 102,58 103,67 115,68" fill={EYE_RED} />
      {/* jagged lava maw */}
      <polygon points="85,78 115,78 111,88 89,88" fill="#1c1917" />
      <path d="M87 83 L92 87 L97 82 L102 87 L107 82 L112 86" fill="none" stroke={LAVA_HOT} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {/* head crack */}
      <LavaCrack d="M100 34 L104 42" />
    </svg>
  );
};

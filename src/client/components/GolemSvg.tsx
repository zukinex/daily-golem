// Daily Golem — SVG golem, drawn from shapes (NOT boxy Decentraland
// primitives). Simplified on purpose so the game can change parts live:
// shoulder spikes break, the gold core hides until both spikes are gone,
// the weapon changes with the daily set, eyes glow in the day's element.
//
// Visual reference: the v6 cover concept (stone golem, glowing gold core,
// cyan crystal shoulder spikes, rune ring).

export type GolemVisualState = 'idle' | 'telegraph' | 'hit' | 'gone' | 'dead';

export type GolemSvgProps = {
  /** Element accent colour (eyes, glow). */
  elementMain: string;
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
const CRYSTAL = '#22d3ee';
const CRYSTAL_LIGHT = '#a5f3fc';

/** Weapon accent colour from its name (element-flavoured). */
const weaponColor = (weapon: string): string => {
  if (weapon.includes('Kristal')) return CRYSTAL;
  if (weapon.includes('Api') || weapon.includes('Lava')) return '#f97316';
  if (weapon.includes('Es')) return '#7dd3fc';
  if (weapon.includes('Petir')) return '#facc15';
  return '#d6d3d1';
};

/** Simplified weapon shape, drawn upward from the golem's right fist. */
const WeaponShape = ({ weapon }: { weapon: string }) => {
  const fill = weaponColor(weapon);
  const stroke = '#44403c';
  const props = { fill, stroke, strokeWidth: 2, strokeLinejoin: 'round' as const };
  if (weapon.includes('Palu')) {
    return (
      <g>
        <rect x={-4} y={-78} width={8} height={78} rx={3} {...props} />
        <rect x={-22} y={-96} width={44} height={22} rx={5} {...props} />
      </g>
    );
  }
  if (weapon.includes('Kembar')) {
    return (
      <g>
        <polygon points="0,-96 10,-58 -2,-52" {...props} />
        <polygon points="0,-96 -10,-58 2,-52" {...props} transform="rotate(24 0 -52)" />
        <rect x={-8} y={-56} width={16} height={6} rx={2} {...props} />
      </g>
    );
  }
  if (weapon.includes('Pedang') || weapon.includes('Gergaji')) {
    return (
      <g>
        <polygon points="0,-96 9,-58 -9,-58" {...props} />
        <rect x={-11} y={-60} width={22} height={7} rx={2} {...props} />
        <rect x={-4} y={-54} width={8} height={16} rx={3} {...props} />
      </g>
    );
  }
  if (weapon.includes('Kapak')) {
    return (
      <g>
        <rect x={-4} y={-80} width={8} height={80} rx={3} {...props} />
        <polygon points="4,-80 34,-72 30,-48 4,-56" {...props} />
      </g>
    );
  }
  if (weapon.includes('Tombak') || weapon.includes('Trisula')) {
    return (
      <g>
        <rect x={-3} y={-78} width={6} height={78} rx={3} {...props} />
        <polygon points="0,-98 8,-76 -8,-76" {...props} />
        {weapon.includes('Trisula') && (
          <>
            <polygon points="-14,-92 -7,-72 -12,-70" {...props} />
            <polygon points="14,-92 7,-72 12,-70" {...props} />
          </>
        )}
      </g>
    );
  }
  if (weapon.includes('Sabit')) {
    return (
      <g>
        <rect x={-4} y={-78} width={8} height={78} rx={3} {...props} />
        <path d="M 0 -78 Q 34 -84 40 -52 Q 22 -66 2 -64 Z" {...props} />
      </g>
    );
  }
  if (weapon.includes('Rantai')) {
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
  if (weapon.includes('Cambuk')) {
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
  if (weapon.includes('Perisai')) {
    return (
      <path d="M 0 -92 L 26 -80 L 22 -40 Q 12 -18 0 -12 Q -12 -18 -22 -40 L -26 -80 Z" {...props} />
    );
  }
  if (weapon.includes('Busur')) {
    return (
      <g>
        <path d="M 0 -96 Q 40 -48 0 0" fill="none" stroke={fill} strokeWidth={5} strokeLinecap="round" />
        <line x1={0} y1={-96} x2={0} y2={0} stroke={stroke} strokeWidth={2} />
      </g>
    );
  }
  // Gada / Pentung / Tongkat (club / staff) — default fallback.
  return (
    <g>
      <rect x={-7} y={-86} width={14} height={86} rx={7} {...props} />
      <circle cx={0} cy={-88} r={11} {...props} />
    </g>
  );
};

/** One shoulder crystal spike (broken = short stub). */
const Spike = ({ broken, flip }: { broken: boolean; flip: boolean }) => {
  if (broken) {
    return (
      <polygon
        points={flip ? '152,92 146,68 160,72' : '48,92 54,68 40,72'}
        fill={STONE_DARK}
        stroke="#44403c"
        strokeWidth={2}
      />
    );
  }
  return (
    <g>
      <polygon
        points={flip ? '152,92 166,34 136,70' : '48,92 34,34 64,70'}
        fill={CRYSTAL}
        stroke="#0e7490"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <polygon
        points={flip ? '152,92 172,58 146,74' : '48,92 28,58 54,74'}
        fill={CRYSTAL_LIGHT}
        opacity={0.85}
      />
    </g>
  );
};

export const GolemSvg = ({
  elementMain,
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

      {/* legs */}
      <rect x={70} y={168} width={24} height={32} rx={9} fill={STONE_DARK} stroke="#44403c" strokeWidth={2} />
      <rect x={106} y={168} width={24} height={32} rx={9} fill={STONE_DARK} stroke="#44403c" strokeWidth={2} />

      {/* left arm + fist */}
      <rect x={42} y={104} width={22} height={52} rx={10} fill={STONE} stroke="#44403c" strokeWidth={2} transform="rotate(10 53 130)" />
      <circle cx={48} cy={160} r={13} fill={STONE_DARK} stroke="#44403c" strokeWidth={2} />

      {/* right arm + fist (holds the weapon) */}
      <rect x={136} y={104} width={22} height={52} rx={10} fill={STONE} stroke="#44403c" strokeWidth={2} transform="rotate(-10 147 130)" />
      <circle cx={152} cy={158} r={13} fill={STONE_DARK} stroke="#44403c" strokeWidth={2} />
      {weapon && (
        <g transform="translate(152 150) rotate(-28)">
          <WeaponShape weapon={weapon} />
        </g>
      )}

      {/* torso */}
      <ellipse cx={100} cy={138} rx={44} ry={50} fill={STONE} stroke="#44403c" strokeWidth={2.5} />
      <ellipse cx={86} cy={122} rx={16} ry={20} fill={STONE_LIGHT} opacity={0.5} />
      {/* cracks */}
      <path d="M 78 118 l 10 12 l -6 10" fill="none" stroke="#44403c" strokeWidth={2} strokeLinecap="round" />
      <path d="M 122 160 l -8 10 l 6 8" fill="none" stroke="#44403c" strokeWidth={2} strokeLinecap="round" />

      {/* gold core: stone plate while hidden, glowing core once exposed */}
      {coreExposed ? (
        <g>
          <circle cx={100} cy={140} r={24} fill={elementGlow} opacity={0.35} />
          <circle cx={100} cy={140} r={16} fill="url(#coreGlow)" stroke="#92400e" strokeWidth={2} />
          <circle cx={95} cy={135} r={4} fill="#fef3c7" />
        </g>
      ) : (
        <g>
          <circle cx={100} cy={140} r={15} fill={STONE_DARK} stroke="#44403c" strokeWidth={2} />
          <path d="M 92 132 l 8 8 l -4 8" fill="none" stroke="#44403c" strokeWidth={2} strokeLinecap="round" />
        </g>
      )}

      {/* shoulder spikes */}
      <Spike broken={spikeLeftBroken} flip={false} />
      <Spike broken={spikeRightBroken} flip />

      {/* head */}
      <ellipse cx={100} cy={76} rx={27} ry={23} fill={STONE} stroke="#44403c" strokeWidth={2.5} />
      <path d="M 82 66 l 12 4 M 118 66 l -12 4" stroke="#44403c" strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={89} cy={76} r={4.5} fill={elementMain} />
      <circle cx={111} cy={76} r={4.5} fill={elementMain} />
      <circle cx={89} cy={76} r={8} fill={elementMain} opacity={0.25} />
      <circle cx={111} cy={76} r={8} fill={elementMain} opacity={0.25} />
      <path d="M 90 92 q 10 6 20 0" fill="none" stroke="#44403c" strokeWidth={2.5} strokeLinecap="round" />
    </svg>
  );
};

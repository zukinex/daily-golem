/* Render the weapon-overlay SVG (same structure as GolemSprite's overlay)
   for a given weapon name. Usage:
   npx tsx --tsconfig tools/tsconfig.client.json render-weapon-svg.ts "Stone Axe" /tmp/weapons/stone-axe.svg */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { writeFileSync } from 'fs';
import { WeaponShape } from './src/client/components/GolemSvg.tsx';

const weapon = process.argv[2] ?? 'Stone Axe';
const out = process.argv[3] ?? '/tmp/weapon.svg';

const el = React.createElement(
  'svg',
  { viewBox: '-40 -100 80 100', xmlns: 'http://www.w3.org/2000/svg' },
  React.createElement(
    'g',
    { transform: 'rotate(-28)' },
    React.createElement(WeaponShape, { weapon }),
  ),
);

const svg = renderToStaticMarkup(el);
writeFileSync(out, svg);
console.log(`wrote ${out} (${svg.length} bytes)`);

/* Render GolemSvg to static SVG markup for a given weapon.
   Usage: npx ts-node --transpile-only render-golem-svg.ts "Stone Axe" out.svg */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { writeFileSync } from 'fs';
import { GolemSvg } from './src/client/components/GolemSvg.tsx';

const weapon = process.argv[2] ?? 'Stone Axe';
const out = process.argv[3] ?? '/tmp/golem-test.svg';

const el = React.createElement(GolemSvg, {
  elementGlow: '#f59e0b',
  weapon,
  spikeLeftBroken: false,
  spikeRightBroken: false,
  coreExposed: false,
  visualState: 'idle' as const,
});

const inner = renderToStaticMarkup(el);
// renderToStaticMarkup returns the <svg ...>...</svg> element.
const svg = inner.startsWith('<svg')
  ? inner
  : `<svg viewBox="0 0 200 215" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
writeFileSync(out, svg);
console.log(`wrote ${out} (${svg.length} bytes)`);

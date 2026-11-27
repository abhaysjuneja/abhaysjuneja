// Draws assets/src/button.svg and .png: the "Check out my builds ↗" pill baked into the room GIF's
// bottom right corner (by the portfolio repo's design/capture-profile-room.mjs --badge).
//   node scripts/button.mjs   (needs rsvg-convert: brew install librsvg)
import opentype from 'opentype.js';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const font = opentype.parse(readFileSync(resolve(here, 'fonts/Inter.ttf')).buffer);
const TEXT = 'Check out my builds', SIZE = 14, SCALE = 2; // drawn at 2x, the GIF overlay scales it
const H = 34, PADL = 16, GAP = 9, ARROW = 9, PADR = 15;

let x = PADL;
const path = new opentype.Path();
const glyphs = [...TEXT].map((c) => font.charToGlyph(c));
glyphs.forEach((g, i) => {
  path.extend(g.getPath(x, 0, SIZE));
  x += (g.advanceWidth * SIZE) / font.unitsPerEm;
  if (glyphs[i + 1]) x += (font.getKerningValue(g, glyphs[i + 1]) * SIZE) / font.unitsPerEm;
});
const b = path.getBoundingBox();
const dy = H / 2 - (b.y1 + b.y2) / 2;
const ax = x + GAP, ay = H / 2 + ARROW / 2; // arrow's bottom left
const W = Math.ceil(ax + ARROW + PADR);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}">
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="${(H - 1) / 2}" fill="#0e1624" fill-opacity=".92" stroke="#5d9bf5" stroke-opacity=".7"/>
  <path transform="translate(0 ${dy.toFixed(2)})" d="${path.toPathData(2)}" fill="#e8edf5"/>
  <path d="M${ax} ${ay}L${ax + ARROW} ${ay - ARROW}M${ax + 2.5} ${ay - ARROW}H${ax + ARROW}V${ay - ARROW + 6.5}" fill="none" stroke="#ff8a4c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;
const out = resolve(here, '../assets/src/button.svg');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, svg);
execFileSync('rsvg-convert', [out, '-o', out.replace(/\.svg$/, '.png')]);
console.log(`${out} (+ .png): ${W} x ${H}`);

// Draws assets/banner.svg: the name as a neon sign on a faint brick wall, like the headings on
// abhaysjuneja.github.io. Text is turned into paths (an SVG shown as an <img> can't load web
// fonts). CSS animation inside the SVG: the cables draw in, the sign flickers on, then blips
// now and then.
//
//   npm i && node scripts/banner.mjs
import opentype from 'opentype.js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, '../assets/banner.svg');
const script = opentype.parse(readFileSync(resolve(here, 'fonts/Sacramento-Regular.ttf')).buffer);
const sans = opentype.parse(readFileSync(resolve(here, 'fonts/Inter.ttf')).buffer);

const W = 1200, H = 300, BG = '#0a101b';
const NAME = 'Abhayjeet S. Juneja';
const ROLES = 'Engineer, ML & Robotics.  Founder, JouleWorx.';

// lay out glyphs by hand (cmap + kerning): opentype.js's shaper chokes on these fonts' ccmp tables
function pathOf(font, text, x, y, size, spacing = 0) {
  const path = new opentype.Path();
  const scale = size / font.unitsPerEm;
  const glyphs = [...text].map((ch) => font.charToGlyph(ch));
  glyphs.forEach((g, i) => {
    path.extend(g.getPath(x, y, size));
    x += g.advanceWidth * scale + spacing * size;
    if (glyphs[i + 1]) x += font.getKerningValue(g, glyphs[i + 1]) * scale;
  });
  return path;
}
// centre a line of text as one path
function line(font, text, size, cy, spacing = 0) {
  const b = pathOf(font, text, 0, 0, size, spacing).getBoundingBox();
  const x = (W - (b.x2 - b.x1)) / 2 - b.x1;
  const y = cy - (b.y1 + b.y2) / 2;
  const p = pathOf(font, text, x, y, size, spacing);
  return { d: p.toPathData(2), box: p.getBoundingBox() };
}
const name = line(script, NAME, 112, 128);
const roles = line(sans, ROLES, 21, 236, 0.04);

const pad = 22; // gap between the sign and the cables
const left = name.box.x1 - pad, right = name.box.x2 + pad;
const cableY = 132;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${NAME}. ${ROLES.replace(/&/g, "&amp;")}">
<defs>
  <pattern id="brick" width="168" height="72" patternUnits="userSpaceOnUse" x="${W / 2 - 84}" y="-14">
    <path d="M0 .5H168M0 36.5H168M.5 0V36M84.5 0V36M42.5 36V72M126.5 36V72" fill="none" stroke="#5d9bf5" stroke-opacity=".14"/>
  </pattern>
  <linearGradient id="fx" x1="0" x2="1"><stop offset=".04" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff"/><stop offset=".7" stop-color="#fff"/><stop offset=".96" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="fy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".85" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <mask id="mx"><rect width="${W}" height="${H}" fill="url(#fx)"/></mask>
  <mask id="my"><rect width="${W}" height="${H}" fill="url(#fy)"/></mask>
  <radialGradient id="plug"><stop offset=".45" stop-color="#ff8a4c" stop-opacity=".75"/><stop offset=".6" stop-color="#ff8a4c" stop-opacity=".18"/><stop offset="1" stop-color="#ff8a4c" stop-opacity="0"/></radialGradient>
  <filter id="glow" x="-10%" y="-30%" width="120%" height="160%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="1.6" result="a"/>
    <feFlood flood-color="#7fb2ff" flood-opacity=".6"/><feComposite in2="a" operator="in" result="g1"/>
    <feGaussianBlur in="SourceAlpha" stdDeviation="4.5" result="b"/>
    <feFlood flood-color="#2f6fdf" flood-opacity=".45"/><feComposite in2="b" operator="in" result="g2"/>
    <feMerge><feMergeNode in="g2"/><feMergeNode in="g1"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>
<style>
  .cable { stroke-dasharray: 600; stroke-dashoffset: 600; animation: draw .8s cubic-bezier(.6,0,.2,1) .2s forwards; }
  .cl { animation-name: drawl; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  @keyframes drawl { to { stroke-dashoffset: 0; } }
  .plug { opacity: 0; animation: show .2s 1s forwards; }
  @keyframes show { to { opacity: 1; } }
  .lit { opacity: 0; animation: on 1.1s steps(1, end) .95s both; }
  @keyframes on { 0% { opacity: 0 } 8% { opacity: 1 } 14% { opacity: 0 } 30% { opacity: 1 } 36% { opacity: .35 } 52%, 100% { opacity: 1 } }
  .blip { animation: blip 11s steps(1, end) 4s infinite; }
  @keyframes blip { 0%, 93% { opacity: 1 } 94% { opacity: .3 } 95% { opacity: 1 } 96.5% { opacity: .55 } 97.5%, 100% { opacity: 1 } }
  .roles { opacity: 0; animation: show .9s ease 1.9s forwards; }
</style>
<rect width="${W}" height="${H}" fill="${BG}"/>
<g mask="url(#mx)"><rect width="${W}" height="${H}" fill="url(#brick)" mask="url(#my)"/></g>
<g stroke="#33425f" stroke-width="1.2" fill="none">
  <path class="cable cl" d="M${left} ${cableY}H${60}"/>
  <path class="cable" d="M${right} ${cableY}H${W - 60}"/>
</g>
<circle class="plug" cx="60" cy="${cableY}" r="7" fill="url(#plug)"/>
<circle class="plug" cx="${W - 60}" cy="${cableY}" r="7" fill="url(#plug)"/>
<path d="${name.d}" fill="#4a5a78"/>
<g class="blip"><g class="lit"><path d="${name.d}" fill="#eef5ff" filter="url(#glow)"/></g></g>
<path class="roles" d="${roles.d}" fill="#8f9bb0"/>
</svg>
`;

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, svg);
console.log(`${OUT}: ${(svg.length / 1024).toFixed(0)} KB, name ${Math.round(name.box.x2 - name.box.x1)}px wide`);

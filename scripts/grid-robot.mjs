// Draws assets/grid-robot.svg: the last year of contributions as a line-art occupancy grid, with
// a top-down rover (after the portfolio site's grid robots) driving cell to cell, stopping to
// sweep its lidar. Cells light up as the beam passes them and fade back. Pure SMIL, so it plays
// inside an <img> on GitHub. No dependencies (Node 20+).
//
//   GITHUB_TOKEN=$(gh auth token) node scripts/grid-robot.mjs [--user abhaysjuneja] [--out assets/grid-robot.svg]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const USER = arg('user', process.env.GH_USER || 'abhaysjuneja');
const OUT = resolve(arg('out', 'assets/grid-robot.svg'));
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error('GITHUB_TOKEN is not set');

// look
const BG = '#0a101b', BLUE = '#5d9bf5', BOT = '#cfe0ff', GREY = '#7d8aa0';
const PITCH = 17, CELL = 13, PAD = 24, TOP = 22, BOTTOM = 34;
const LEVEL = { NONE: 0, FIRST_QUARTILE: 0.3, SECOND_QUARTILE: 0.5, THIRD_QUARTILE: 0.75, FOURTH_QUARTILE: 1 };
// motion
const SPEED = 6; // cells per second
const TURN = 0.3; // seconds per quarter turn
const SCAN = 2.2; // seconds a lidar sweep takes
const RANGE = 3.6; // lidar range, in cells
const HOLD = 0.35, FADE = 2.6; // a lit cell holds, then fades back over this long

const query = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
  totalContributions weeks { contributionDays { date weekday contributionCount contributionLevel } } } } } }`;
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'grid-robot' },
  body: JSON.stringify({ query, variables: { login: USER } }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
const cal = json.data.user.contributionsCollection.contributionCalendar;

// grid: cols = weeks, rows = weekdays (Sunday on top, like GitHub)
const cols = cal.weeks.length, rows = 7;
const cells = [];
cal.weeks.forEach((w, c) => w.contributionDays.forEach((d) =>
  cells.push({ c, r: d.weekday, n: d.contributionCount, a: LEVEL[d.contributionLevel] ?? 0, date: d.date })));
const at = new Map(cells.map((k) => [`${k.c},${k.r}`, k]));
const lastDate = cells.at(-1).date;

// a small seeded random, so the route changes daily but each day's file is stable
let seed = [...lastDate].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

// stops: out along the top half of the year, back along the bottom half, the busiest cell of each
// stretch (or a random one where it was quiet), so the loop ends where it started
const BINS = 7;
const pick = (c0, c1, r0, r1) => {
  const pool = cells.filter((k) => k.c >= c0 && k.c < c1 && k.r >= r0 && k.r <= r1);
  const busy = pool.filter((k) => k.n > 0).sort((a, b) => b.n - a.n);
  return busy[0] || pool[Math.floor(rand() * pool.length)];
};
const stops = [];
for (let b = 0; b < BINS; b++) stops.push(pick(Math.floor((b * cols) / BINS), Math.floor(((b + 1) * cols) / BINS), 0, 3));
for (let b = BINS - 1; b >= 0; b--) stops.push(pick(Math.floor((b * cols) / BINS), Math.floor(((b + 1) * cols) / BINS), 4, 6));

// timeline: a list of poses {t, x, y, h} (cell units, heading in radians, unwrapped)
const poses = [];
const scans = []; // {t, x, y, h}
let t = 0, x = stops.at(-1).c, y = stops.at(-1).r, h = 0;
poses.push({ t, x, y, h });
const turnTo = (target) => {
  let d = target - h;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  if (Math.abs(d) < 1e-6) return;
  t += (TURN * Math.abs(d)) / (Math.PI / 2);
  h += d;
  poses.push({ t, x, y, h });
};
const driveTo = (nx, ny) => {
  if (nx === x && ny === y) return;
  turnTo(Math.atan2(ny - y, nx - x));
  t += Math.hypot(nx - x, ny - y) / SPEED;
  x = nx; y = ny;
  poses.push({ t, x, y, h });
};
for (const s of stops) {
  driveTo(s.c, y); // along the row first, then across
  driveTo(s.c, s.r);
  scans.push({ t, x, y, h });
  t += SCAN;
  poses.push({ t, x, y, h });
}
const T = t; // loop length; the rover is back on the last stop, where it started

// when each cell is lit: as the beam's bearing passes it during a scan in range
const events = new Map(); // key -> times
for (const s of scans) {
  for (const k of cells) {
    const dx = k.c - s.x, dy = k.r - s.y, d = Math.hypot(dx, dy);
    if (d > RANGE) continue;
    let rel = d < 1e-6 ? 0 : Math.atan2(dy, dx) - s.h;
    rel = ((rel % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const key = `${k.c},${k.r}`;
    if (!events.has(key)) events.set(key, []);
    events.get(key).push(s.t + (rel / (2 * Math.PI)) * SCAN);
  }
}

const f = (v) => +v.toFixed(3);
const px = (c) => PAD + c * PITCH + CELL / 2;
const py = (r) => TOP + r * PITCH + CELL / 2;
const W = PAD * 2 + cols * PITCH - (PITCH - CELL);
const H = TOP + rows * PITCH - (PITCH - CELL) + BOTTOM;

// keyframe list for a value that rests at `base` and pulses to `peak` at each time
function pulses(times, base, peak) {
  const kt = [0], vs = [base];
  let last = 0;
  for (const tt of times.sort((a, b) => a - b)) {
    const up = Math.max(tt - 0.08, last), top = tt + HOLD, down = Math.min(top + FADE, T);
    if (up >= T || up < last) continue;
    kt.push(up, tt, Math.min(top, T), down); vs.push(base, peak, peak, base);
    last = down;
  }
  if (kt.at(-1) < T) { kt.push(T); vs.push(base); }
  // a pulse cut off at the loop's end: start the loop at the same level so it does not jump
  vs[0] = vs.at(-1);
  return { keyTimes: kt.map((k) => f(k / T)).join(';'), values: vs.map(f).join(';') };
}
const anim = (attr, { keyTimes, values }) =>
  `<animate attributeName="${attr}" dur="${f(T)}s" repeatCount="indefinite" keyTimes="${keyTimes}" values="${values}"/>`;

let grid = '';
for (const k of cells) {
  const times = events.get(`${k.c},${k.r}`) || [];
  const base = k.a ? 0.12 + 0.5 * k.a : 0;
  const peak = k.a ? 0.25 + 0.75 * k.a : 0.16;
  const fill = times.length ? anim('fill-opacity', pulses([...times], base, peak)) : '';
  const line = times.length ? anim('stroke-opacity', pulses([...times], k.a ? 0.35 : 0.12, k.a ? 1 : 0.4)) : '';
  grid += `<rect x="${px(k.c) - CELL / 2}" y="${py(k.r) - CELL / 2}" width="${CELL}" height="${CELL}" rx="2" fill="${BLUE}" fill-opacity="${f(base)}" stroke="${BLUE}" stroke-opacity="${k.a ? 0.35 : 0.12}">${fill}${line}</rect>`;
}

// the rover's path: translate and heading, keyframed on the same clock
const kt = poses.map((p) => f(p.t / T)).join(';');
const move = poses.map((p) => `${f(px(p.x))},${f(py(p.y))}`).join(';');
const turn = poses.map((p) => f((p.h * 180) / Math.PI)).join(';');
// the beam: off between scans, one turn per scan, starting along the heading
const bk = [0], bv = [0], bo = [0];
for (const s of scans) {
  const a = f((s.h * 180) / Math.PI);
  bk.push(s.t, s.t, s.t + SCAN, s.t + SCAN); bv.push(a, a, a + 360, a + 360); bo.push(0, 0.55, 0.55, 0);
}
bk.push(T); bv.push(bv.at(-1)); bo.push(0);
const bkt = bk.map((k) => f(k / T)).join(';');
const R = RANGE * PITCH;

const rover = `
  <g stroke="${BOT}" stroke-width="1.1" fill="none" stroke-linejoin="round" stroke-opacity="0.9">
    <rect x="-9" y="-6" width="18" height="12" rx="1.5" fill="${BG}" fill-opacity="0.85"/>
    ${[[-6, -8], [6, -8], [-6, 8], [6, 8]].map(([a, b]) => `<rect x="${a - 3}" y="${b - 1.5}" width="6" height="3" rx="0.8" fill="${BG}"/>`).join('')}
    <circle cx="-2" cy="0" r="3"/>
    <path d="M9 0H14M14 -3V3M14 -3H17M14 3H17"/>
  </g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${cal.totalContributions} contributions in the last year, scanned by a little rover">
<defs>
  <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${BLUE}"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0"/></linearGradient>
  <radialGradient id="fan" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(${R})"><stop offset="0" stop-color="${BLUE}" stop-opacity="0.18"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${W}" height="${H}" rx="10" fill="${BG}"/>
<g>${grid}</g>
<g>
  <animateTransform attributeName="transform" type="translate" dur="${f(T)}s" repeatCount="indefinite" keyTimes="${kt}" values="${move}"/>
  <g opacity="0">
    <animate attributeName="opacity" dur="${f(T)}s" repeatCount="indefinite" keyTimes="${bkt}" values="${bo.map(f).join(';')}"/>
    <g>
      <animateTransform attributeName="transform" type="rotate" dur="${f(T)}s" repeatCount="indefinite" keyTimes="${bkt}" values="${bv.map(f).join(';')}"/>
      <path d="M0 0L${f(R)} 0A${f(R)} ${f(R)} 0 0 0 ${f(R * Math.cos(-0.5))} ${f(R * Math.sin(-0.5))}Z" fill="url(#fan)"/>
      <line x1="0" y1="0" x2="${f(R)}" y2="0" stroke="url(#beam)" stroke-width="1.2"/>
    </g>
  </g>
  <g transform="scale(1.4)">
    <g>
      <animateTransform attributeName="transform" type="rotate" dur="${f(T)}s" repeatCount="indefinite" keyTimes="${kt}" values="${turn}"/>
      ${rover}
    </g>
  </g>
</g>
<text x="${PAD}" y="${H - 12}" fill="${GREY}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="11">${cal.totalContributions} contributions in the last year</text>
</svg>
`;

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, svg);
console.log(`${OUT}: ${cols}x${rows} cells, ${stops.length} stops, ${f(T)} s loop, ${(svg.length / 1024).toFixed(0)} KB`);

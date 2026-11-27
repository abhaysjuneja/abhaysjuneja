// Draws assets/stats.svg: a stats card in the site's style that counts private work too.
// - Contributions, streaks and the busiest day come from the contribution calendar, which
//   includes private contributions (as counts) for any token, the workflow's own included.
// - Languages need a token that can read the org's private repos (STATS_TOKEN, read-only); without it
//   the languages row is left out. Forks and the built-site repo are skipped.
//
//   GITHUB_TOKEN=$(gh auth token) STATS_TOKEN=$(gh auth token) node scripts/stats.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const USER = process.env.GH_USER || 'abhaysjuneja';
const ORGS = ['JouleWorx'];
const SKIP = new Set([`${USER}/${USER}.github.io`]);
const OUT = resolve('assets/stats.svg');
const TOKEN = process.env.GITHUB_TOKEN, LANG_TOKEN = process.env.STATS_TOKEN;
if (!TOKEN) throw new Error('GITHUB_TOKEN is not set');

const BG = '#0a101b', BLUE = '#5d9bf5', INK = '#e8edf5', GREY = '#7d8aa0', LINE = '#1c2940';
const LANG_COL = ['#5d9bf5', '#ff8a4c', '#8fb9f7', '#c9894f', '#3d6fb8', '#6f7d94'];

const gh = async (token, path, body) => {
  const res = await fetch(`https://api.github.com${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `bearer ${token}`, 'User-Agent': 'profile-stats', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`${path}: ${JSON.stringify(json.errors || json)}`);
  return json;
};

// the calendar
const q = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
  totalContributions weeks { contributionDays { date contributionCount } } } } } }`;
const cal = (await gh(TOKEN, '/graphql', { query: q, variables: { login: USER } })).data.user.contributionsCollection.contributionCalendar;
const days = cal.weeks.flatMap((w) => w.contributionDays);
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount ? run + 1 : 0; longest = Math.max(longest, run); }
// the current streak may still be open today: count back from today, or from yesterday if today is empty
let current = 0;
for (let i = days.length - 1 - (days.at(-1).contributionCount ? 0 : 1); i >= 0 && days[i].contributionCount; i--) current++;
const active = days.filter((d) => d.contributionCount).length;
const best = days.reduce((a, d) => (d.contributionCount > a.contributionCount ? d : a), days[0]);
const fmt = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// languages, by bytes across own and org repos (private ones only with STATS_TOKEN)
let langs = [];
if (LANG_TOKEN) {
  try {
    const list = async (path) => {
      const all = [];
      for (let p = 1; ; p++) {
        const page = await gh(LANG_TOKEN, `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${p}`);
        all.push(...page);
        if (page.length < 100) return all;
      }
    };
    // own public repos, plus every repo of the orgs the token can read (a fine-grained token with
    // the org as resource owner and Metadata: read-only is enough)
    const seen = new Set();
    const repos = [
      ...(await list(`/users/${USER}/repos?type=owner`)),
      ...(await Promise.all(ORGS.map((o) => list(`/orgs/${o}/repos?type=all`)))).flat(),
    ].filter((r) => !r.fork && !r.archived && !SKIP.has(r.full_name) && !seen.has(r.full_name) && seen.add(r.full_name));
    const bytes = {};
    for (const r of repos) {
      for (const [l, b] of Object.entries(await gh(LANG_TOKEN, `/repos/${r.full_name}/languages`))) bytes[l] = (bytes[l] || 0) + b;
    }
    const total = Object.values(bytes).reduce((a, b) => a + b, 0) || 1;
    const top = Object.entries(bytes).sort((a, b) => b[1] - a[1]);
    langs = top.slice(0, 5).map(([l, b]) => ({ l, p: b / total }));
    const rest = 1 - langs.reduce((a, x) => a + x.p, 0);
    if (rest > 0.005) langs.push({ l: 'Other', p: rest });
  } catch (e) {
    // an expired or revoked token: draw the card without languages rather than fail
    console.warn(`languages skipped: ${e.message.slice(0, 200)}`);
    langs = [];
  }
}

// the card
const W = 800, PAD = 24;
const tiles = [
  [cal.totalContributions.toLocaleString('en-US'), 'contributions, last year'],
  [String(current), `day${current === 1 ? '' : 's'} current streak`],
  [String(longest), 'days longest streak'],
  [String(active), 'active days'],
  [String(best.contributionCount), `busiest day, ${fmt(best.date)}`],
];
const tw = (W - PAD * 2) / tiles.length;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
let body = tiles.map(([n, label], i) => {
  const x = PAD + i * tw;
  return `${i ? `<line x1="${x}" y1="${PAD + 4}" x2="${x}" y2="${PAD + 58}" stroke="${LINE}"/>` : ''}
  <text x="${x + tw / 2}" y="${PAD + 34}" text-anchor="middle" fill="${INK}" font-size="28" font-weight="600">${esc(n)}</text>
  <text x="${x + tw / 2}" y="${PAD + 56}" text-anchor="middle" fill="${GREY}" font-size="12">${esc(label)}</text>`;
}).join('');
let H = PAD * 2 + 62;
if (langs.length) {
  const y = H + 4, bw = W - PAD * 2;
  let x = PAD;
  body += `<line x1="${PAD}" y1="${y - 14}" x2="${W - PAD}" y2="${y - 14}" stroke="${LINE}"/>`;
  body += `<clipPath id="bar"><rect x="${PAD}" y="${y}" width="${bw}" height="8" rx="4"/></clipPath><g clip-path="url(#bar)">`;
  langs.forEach((g, i) => { body += `<rect x="${x.toFixed(1)}" y="${y}" width="${(g.p * bw + 0.5).toFixed(1)}" height="8" fill="${LANG_COL[i]}"/>`; x += g.p * bw; });
  body += '</g>';
  const cw = bw / langs.length;
  langs.forEach((g, i) => {
    const lx = PAD + i * cw;
    body += `<circle cx="${lx + 5}" cy="${y + 28}" r="4" fill="${LANG_COL[i]}"/><text x="${lx + 15}" y="${y + 32}" fill="${GREY}" font-size="12"><tspan fill="${INK}">${esc(g.l)}</tspan> ${(g.p * 100).toFixed(1)}%</text>`;
  });
  H = y + 32 + PAD;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" role="img" aria-label="${cal.totalContributions} contributions in the last year, longest streak ${longest} days">
<rect width="${W}" height="${H}" rx="10" fill="${BG}"/>
${body}
</svg>
`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, svg);
console.log(`${OUT}: ${cal.totalContributions} contributions, streak ${current}/${longest}, ${langs.map((g) => `${g.l} ${(g.p * 100).toFixed(1)}%`).join(', ') || 'no languages (no STATS_TOKEN)'}`);

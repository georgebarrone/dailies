// Builds data/movie.json from scripts/movies.txt. Run: node scripts/make-movie.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('./movies.txt', import.meta.url), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
const fail = m => { throw new Error(m); };
const films = [], titles = new Set();
let film = null, extra = false;
for (const raw of src) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  if (line === '== TITLES') { extra = true; continue; }
  if (extra) {
    const m = line.match(/^(\d{4}): (.+)$/) || fail('Bad title line: ' + line);
    for (const t of m[2].split(';')) titles.add(`${t.trim()} (${m[1]})`);
  } else if (line.startsWith('@ ')) {
    const [t, y, alt] = line.slice(2).split('|').map(s => s.trim());
    if (!t || !/^\d{4}$/.test(y)) fail('Bad film line: ' + line);
    films.push(film = { t, y: +y, alt: alt ? alt.split(';').map(s => s.trim()) : [], c: [] });
  } else film ? film.c.push(line) : fail('Clue before any film: ' + line);
}

// Title words that must not appear in a clue. A title made only of small words (Up, Big) keeps them all.
const SMALL = new Set('a an the of and in on to for at with from is it my i you me his her its or by as be when who one all day e t s'.split(' '));
const words = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]s\b/g, '').replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const stem = w => w.length > 3 ? w.replace(/s$/, '') : w;
for (const f of films) {
  if (f.c.length !== 6) fail(`${f.t}: ${f.c.length} clues, needs 6`);
  for (const name of [f.t, ...f.alt]) {
    const all = words(name), big = all.filter(w => !SMALL.has(w));
    const banned = new Set((big.length ? big : all).map(stem));
    f.c.forEach((c, i) => { const hit = words(c).find(w => banned.has(stem(w))); if (hit) fail(`${f.t}: clue ${i + 1} contains "${hit}"`); });
    titles.add(`${name} (${f.y})`);
  }
}
if (new Set(films.map(f => `${f.t} (${f.y})`)).size !== films.length) fail('A film is listed twice');

// Seeded shuffle, retried until no two films within a week share a series, director or lead.
let seed = 20261201;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const LINKS = ['Spielberg', 'Zemeckis', 'Nolan', 'Scorsese', 'Kubrick', 'Ridley Scott', 'Cameron', 'Tarantino', 'Pixar', 'Disney', 'Coen', 'Miyazaki', 'John Hughes', 'Rob Reiner', 'Tom Hanks', 'DiCaprio', 'Robin Williams', 'Harrison Ford', 'George Lucas', 'Stephen King', 'Burton', 'Fincher', 'Peter Weir', 'Bill Murray', 'Jim Carrey', 'Matt Damon'];
const links = f => LINKS.filter(n => f.c.join(' ').includes(n));
const close = (a, b, gap) => (gap <= 7 && a.k.some(k => b.k.includes(k))) || (gap <= 2 && Math.abs(a.y - b.y) <= 1);
films.forEach(f => f.k = links(f));
const order = [], left = [...films];
for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
while (left.length) {
  // Fewest clashes with what is already placed; the list also wraps round to day one.
  const n = films.length, score = f => order.reduce((s, o, i) => s + close(f, o, Math.min(order.length - i, n - order.length + i)), 0);
  let best = 0, low = Infinity;
  left.forEach((f, i) => { const s = score(f); if (s < low) { low = s; best = i; } });
  order.push(...left.splice(best, 1));
}

const days = order.map(({ t, y, alt, c }) => Buffer.from(JSON.stringify({ t, y, alt, c }), 'utf8').toString('base64'));
const sorted = [...titles].sort((a, b) => a.localeCompare(b, 'en'));
writeFileSync(new URL('../data/movie.json', import.meta.url), JSON.stringify({ titles: sorted, days }) + '\n');
console.log(`${films.length} films, ${sorted.length} titles`);

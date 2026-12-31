// Builds data/lattice.json: 365 original Daily Lattice puzzles. Seeded, so reruns give the same file.
// Usage: node scripts/make-lattice.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const COUNT = 365, MIN_SWAPS = 10, RECENT = 7;
const root = new URL('../', import.meta.url);
const words = [...new Set(readFileSync(new URL('scripts/clues.txt', root), 'utf8')
  .split(/\r?\n/).map(l => l.split('|')[0].trim()).filter(w => /^[a-z]{5}$/.test(w)))];

let seed = +process.env.SEED || 0x1a77ce;
const rand = () => { // mulberry32
  let t = seed = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const CELLS = [...Array(25).keys()].filter(i => !(Math.floor(i / 5) % 2 && (i % 5) % 2));
const LINES = [0, 2, 4].flatMap(n => [[0, 1, 2, 3, 4].map(k => n * 5 + k), [0, 1, 2, 3, 4].map(k => k * 5 + n)]);
const CROSS = [0, 2, 4, 10, 12, 14, 20, 22, 24];

// ---------- solutions ----------
const byEvens = new Map();
for (const w of words) { const k = w[0] + w[2] + w[4]; if (!byEvens.has(k)) byEvens.set(k, []); byEvens.get(k).push(w); }
const uses = new Map(words.map(w => [w, 0]));
const seen = new Set();

function square(banned) {
  const pool = words.filter(w => !banned.has(w));
  const least = Math.min(...pool.map(w => uses.get(w)));
  const rare = pool.filter(w => uses.get(w) <= least + 1);
  let best = null, bestScore = Infinity, found = 0;
  for (let tries = 0; tries < 60000 && found < 40; tries++) {
    const rows = [0, 1, 2].map(() => pool[Math.floor(rand() * pool.length)]);
    if (tries % 2) rows[Math.floor(rand() * 3)] = rare[Math.floor(rand() * rare.length)];
    if (new Set(rows).size < 3) continue;
    const chosen = [...rows];
    for (const c of [0, 2, 4]) {
      const fit = (byEvens.get(rows[0][c] + rows[1][c] + rows[2][c]) || []).filter(w => !banned.has(w) && !chosen.includes(w));
      if (!fit.length) break;
      const low = Math.min(...fit.map(w => uses.get(w)));
      const top = fit.filter(w => uses.get(w) === low);
      chosen.push(top[Math.floor(rand() * top.length)]);
    }
    if (chosen.length < 6 || seen.has([...chosen].sort().join())) continue;
    found++;
    const score = chosen.reduce((s, w) => s + uses.get(w) ** 2, 0);
    if (score < bestScore) { best = chosen; bestScore = score; }
  }
  return best;
}

function solutionOf(six) {
  const g = Array(25).fill('.');
  const [a, b, c, ...cols] = six;
  [a, b, c].forEach((w, r) => [...w].forEach((ch, k) => g[r * 10 + k] = ch));
  cols.forEach((w, n) => [...w].forEach((ch, k) => g[k * 5 + n * 2] = ch));
  return g.join('');
}

// ---------- exact minimum swaps ----------
// Each misplaced tile is an edge (letter it shows -> letter it needs). The fewest swaps is
// (misplaced tiles) - (most cycles those edges can be split into), over every way of pairing
// up repeated letters.
function minSwaps(p, s) {
  const edges = new Map();
  let m = 0;
  for (let i = 0; i < s.length; i++) if (p[i] !== s[i]) { const k = p[i] + s[i]; edges.set(k, (edges.get(k) || 0) + 1); m++; }
  const letters = [...new Set([...edges.keys()].join(''))].sort();
  const n = letters.length, E = Array(n * n).fill(0);
  for (const [k, v] of edges) E[letters.indexOf(k[0]) * n + letters.indexOf(k[1])] = v;
  const memo = new Map();
  const most = () => {
    const key = E.join();
    if (memo.has(key)) return memo.get(key);
    let from = -1, to = -1;
    for (let i = 0; i < n * n; i++) if (E[i]) { from = Math.floor(i / n); to = i % n; break; }
    if (from < 0) return 0;
    // The first remaining edge is in exactly one cycle: try every simple cycle through it.
    let best = 0;
    const used = new Set([from]);
    const walk = at => {
      if (at === from) { best = Math.max(best, 1 + most()); return; }
      if (used.has(at)) return;
      used.add(at);
      for (let next = 0; next < n; next++) if (E[at * n + next]) { E[at * n + next]--; walk(next); E[at * n + next]++; }
      used.delete(at);
    };
    E[from * n + to]--; walk(to); E[from * n + to]++;
    memo.set(key, best);
    return best;
  };
  return m - most();
}

// ---------- scrambles ----------
function scramble(s) {
  for (let tries = 0; tries < 5000; tries++) {
    const greens = 5 + Math.floor(rand() * 4);
    const fixed = new Set(shuffle([...CELLS]).slice(0, greens));
    if (!fixed.has(12) && CROSS.filter(i => fixed.has(i)).length < 2) continue;
    if (LINES.some(l => l.every(i => fixed.has(i)))) continue;
    // Random split of the other tiles into (tiles - 10) cycles, each at least 2 long.
    const free = shuffle(CELLS.filter(i => !fixed.has(i)));
    const sizes = Array(free.length - MIN_SWAPS).fill(2);
    for (let extra = free.length - sizes.length * 2; extra > 0; extra--) sizes[Math.floor(rand() * sizes.length)]++;
    const p = [...s];
    let at = 0;
    for (const size of sizes) {
      const cyc = free.slice(at, at += size);
      cyc.forEach((i, k) => p[i] = s[cyc[(k + 1) % size]]);
    }
    if (free.some(i => p[i] === s[i])) continue;
    const str = p.join('');
    const col = colour(s, str);
    if (col.filter(c => c === 'y').length < 4 || minSwaps(str, s) !== MIN_SWAPS) continue;
    return str;
  }
  return null;
}

const { colour } = await import('../games/lattice.js');
const puzzles = [], history = [];
while (puzzles.length < COUNT) {
  let six = null;
  for (let back = RECENT; !six && back >= 0; back--) six = square(new Set(history.slice(history.length - back).flat()));
  if (!six) throw new Error('No word square found');
  const s = solutionOf(six), p = scramble(s);
  seen.add([...six].sort().join());
  if (!p) continue;
  six.forEach(w => uses.set(w, uses.get(w) + 1));
  history.push(six);
  puzzles.push(Buffer.from(JSON.stringify({ s, p })).toString('base64'));
}

writeFileSync(process.env.OUT || new URL('../data/lattice.json', import.meta.url), JSON.stringify(puzzles) + '\n');
const counts = [...uses.values()], used = counts.filter(Boolean);
console.log(`${puzzles.length} puzzles, ${used.length}/${words.length} words used, ${Math.min(...used)}-${Math.max(...used)} times each`);

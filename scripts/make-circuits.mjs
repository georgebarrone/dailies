// Builds data/circuits.json from scripts/links.txt. Run: node scripts/make-circuits.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const COUNT = 120, W = 3, MAXLEN = 11;
let seed = +process.env.SEED || 20261230;
const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const after = new Map(), before = new Map();
const add = (m, k, v) => (m.get(k) || m.set(k, new Set()).get(k)).add(v);
for (const line of readFileSync(new URL('links.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!line) continue;
  const [a, b] = line.split('|');
  if (a.length <= MAXLEN && b.length <= MAXLEN) { add(after, a, b); add(before, b, a); }
}
const words = [...new Set([...after.keys(), ...before.keys()])].sort();
const none = new Set();
const degree = w => (after.get(w)?.size || 0) + (before.get(w)?.size || 0);

// ---------- layouts ----------
function layout() {
  const h = rand() < 0.55 ? 4 : 5, n = W * h;
  const near = i => [i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i - W, i + W < n ? i + W : -1].filter(j => j >= 0);
  const nb = rand() < 0.6 ? 4 : 5;
  const blanks = [Math.floor(rand() * n)];
  while (blanks.length < nb) {
    const next = blanks.flatMap(near).filter(j => !blanks.includes(j));
    blanks.push(next[Math.floor(rand() * next.length)]);
  }
  // Blank-to-blank links form a tree, so every blank helps another without tangles.
  const edges = [], seen = new Set([blanks[0]]);
  while (seen.size < nb) {
    const opts = [...seen].flatMap(a => near(a).filter(b => blanks.includes(b) && !seen.has(b)).map(b => [a, b]));
    const [a, b] = opts[Math.floor(rand() * opts.length)];
    seen.add(b); edges.push(a < b ? [a, b] : [b, a]);
  }
  const clues = new Set();
  const links = i => edges.filter(e => e.includes(i)).length;
  const clueLinks = i => edges.filter(e => e.includes(i) && !blanks.includes(e[0] === i ? e[1] : e[0])).length;
  const join = (b, c) => { clues.add(c); edges.push(b < c ? [b, c] : [c, b]); };
  const has = (a, b) => edges.some(e => e.includes(a) && e.includes(b));
  for (const b of shuffle([...blanks])) {
    while (links(b) < 3 || clueLinks(b) < 2) {
      const opts = shuffle(near(b).filter(c => !blanks.includes(c) && !has(b, c)));
      if (!opts.length || clues.size >= 9 && !opts.some(c => clues.has(c))) return null;
      join(b, opts.find(c => !clues.has(c) && clues.size < 6) ?? opts.find(c => clues.has(c) && rand() < 0.5) ?? opts[0]);
    }
  }
  if (clues.size > 9) return null;
  while (clues.size < 6) {
    const opts = blanks.flatMap(b => near(b).filter(c => !blanks.includes(c) && !clues.has(c)).map(c => [b, c]));
    if (!opts.length) return null;
    join(...opts[Math.floor(rand() * opts.length)]);
  }
  const used = [...blanks, ...clues];
  if (new Set(used.map(i => i % W)).size < W) return null;
  const rows = used.map(i => Math.floor(i / W)), top = Math.min(...rows), height = Math.max(...rows) - top + 1;
  if (height < 4) return null;
  const shift = i => i - top * W;
  return { w: W, h: height, blanks: blanks.map(shift), clues: [...clues].map(shift), edges: edges.map(e => e.map(shift)).sort((a, b) => a[0] - b[0] || a[1] - b[1]) };
}

// ---------- filling ----------
// Words allowed in cell i by those of its arrows whose other end is known.
function candidates(L, i, known) {
  let sets = [];
  for (const [a, b] of L.edges) {
    if (b === i && known[a]) sets.push(after.get(known[a]) || none);
    if (a === i && known[b]) sets.push(before.get(known[b]) || none);
  }
  if (!sets.length) return null;
  sets.sort((x, y) => x.size - y.size);
  return [...sets[0]].filter(w => sets.every(s => s.has(w)));
}
const alike = (a, b) => a === b || (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 2;

function fill(L, banned, stale) {
  const sol = {}, taken = [];
  const free = w => !taken.some(t => alike(t, w));
  const order = [L.blanks[0]];
  while (order.length < L.blanks.length) order.push(L.blanks.find(b => !order.includes(b) && L.edges.some(e => e.includes(b) && e.some(x => order.includes(x)))));
  for (const i of order) {
    const need = d => L.edges.filter(e => e[d] === i).length;
    const pool = (candidates(L, i, sol) || words).filter(w => free(w) && !banned.has(w) && (after.get(w)?.size || 0) >= need(0) && (before.get(w)?.size || 0) >= need(1));
    if (!pool.length) return null;
    // Favour hub words, but not so much that the same few always appear.
    const weights = pool.map(w => Math.pow(degree(w), 1.3));
    let r = rand() * weights.reduce((a, b) => a + b, 0), k = 0;
    while ((r -= weights[k]) > 0 && k < pool.length - 1) k++;
    taken.push(sol[i] = pool[k]);
  }
  for (const c of shuffle([...L.clues])) {
    const pool = (candidates(L, c, sol) || []).filter(w => free(w) && !stale.has(w));
    if (!pool.length) return null;
    taken.push(sol[c] = pool[Math.floor(rand() * pool.length)]);
  }
  return sol;
}

// Solve box by box from the clues. Succeeds only if every step is forced, which also
// guarantees there is exactly one solution within the bank.
function deduce(L, sol) {
  const known = {};
  for (const c of L.clues) known[c] = sol[c];
  const direct = L.blanks.filter(b => candidates(L, b, known).length === 1).length;
  let left = [...L.blanks], moved = true;
  while (moved && left.length) {
    moved = false;
    for (const b of left) if (candidates(L, b, known).length === 1) { known[b] = sol[b]; left = left.filter(x => x !== b); moved = true; }
  }
  return left.length ? null : direct;
}

// ---------- build ----------
const puzzles = [], shapes = new Map(), history = [], uses = new Map(), pairSeen = new Map();
const key = L => JSON.stringify([L.h, L.blanks.slice().sort(), L.edges]);
for (let tries = 0; puzzles.length < COUNT && tries < 1500000; tries++) {
  const L = layout();
  if (!L || (shapes.get(key(L)) || 0) >= 6) continue;
  const n = puzzles.length;
  // The list wraps round, so the last few also avoid the answers of the first few.
  const banned = new Set([...history.slice(-5), ...history.slice(0, Math.max(0, n + 6 - COUNT))].flatMap(p => p.answers));
  for (const [w, c] of uses) if (c >= 9) banned.add(w);
  const stale = new Set(history.slice(-2).flatMap(p => p.all));
  let sol = null;
  for (let k = 0; k < 40 && !sol; k++) {
    const s = fill(L, banned, stale);
    if (!s) continue;
    const direct = deduce(L, s);
    // At least one way in, and at least one box that needs a solved neighbour.
    if (!direct || direct === L.blanks.length && rand() < 0.95) continue;
    if (L.edges.some(([a, b]) => n - (pairSeen.get(s[a] + '|' + s[b]) ?? -99) <= 20)) continue;
    sol = s;
  }
  if (!sol) continue;
  shapes.set(key(L), (shapes.get(key(L)) || 0) + 1);
  for (const [a, b] of L.edges) pairSeen.set(sol[a] + '|' + sol[b], n);
  const answers = L.blanks.map(b => sol[b]);
  for (const w of answers) uses.set(w, (uses.get(w) || 0) + 1);
  history.push({ answers, all: Object.values(sol) });
  const c = Array.from({ length: L.w * L.h }, (_, i) => sol[i] === undefined ? null : L.blanks.includes(i) ? { a: sol[i] } : { t: sol[i] });
  // alt: words that suit a blank's clue boxes but would leave a neighbouring blank impossible.
  const clueOnly = Object.fromEntries(L.clues.map(i => [i, sol[i]])), alt = {};
  for (const b of L.blanks) { const other = candidates(L, b, clueOnly).filter(w => w !== sol[b]); if (other.length) alt[b] = other; }
  puzzles.push({ w: L.w, h: L.h, c, e: L.edges, ...(Object.keys(alt).length && { alt }) });
}

writeFileSync(process.env.OUT || new URL('../data/circuits.json', import.meta.url), JSON.stringify(puzzles.map(p => Buffer.from(JSON.stringify(p)).toString('base64'))) + '\n');
console.log(`${puzzles.length} puzzles, ${shapes.size} layouts, ${uses.size} different answers`);

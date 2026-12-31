// Writes data/sudoku.json: 365 6x6 puzzles (2x3 boxes). Seeded, so reruns give the same file.
// Every puzzle has one solution and can be finished with naked and hidden singles alone.
import { writeFileSync, mkdirSync } from 'node:fs';

const COUNT = 365;
// Day 0 is Tuesday 2026-12-01: Monday is gentlest, the weekend has the fewest givens.
const GIVENS = [14, 13, 13, 13, 12, 12, 15]; // Tue .. Mon

let seed = +process.env.SEED || 0x5d0c0;
const rand = () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const cells = [...Array(36).keys()], DIGITS = [1, 2, 3, 4, 5, 6];
const row = i => Math.floor(i / 6), col = i => i % 6, box = i => Math.floor(row(i) / 2) * 2 + Math.floor(col(i) / 3);
const units = [row, col, box].flatMap(f => [0, 1, 2, 3, 4, 5].map(n => cells.filter(i => f(i) === n)));
const peers = cells.map(i => cells.filter(j => j !== i && (row(i) === row(j) || col(i) === col(j) || box(i) === box(j))));
const options = (g, i) => DIGITS.filter(d => !peers[i].some(j => g[j] === d));

function fill(g, i = 0) {
  if (i === 36) return true;
  for (const d of shuffle(options(g, i))) { g[i] = d; if (fill(g, i + 1)) return true; }
  g[i] = 0;
  return false;
}
function countSolutions(g, limit = 2) {
  let at = -1, opts;
  for (const i of cells) if (!g[i]) { const o = options(g, i); if (!opts || o.length < opts.length) { at = i; opts = o; } }
  if (at < 0) return 1;
  let n = 0;
  for (const d of opts) { g[at] = d; n += countSolutions(g, limit - n); g[at] = 0; if (n >= limit) break; }
  return n;
}
function singlesSolve(puzzle) {
  const g = [...puzzle];
  for (let moved = true; moved;) {
    moved = false;
    for (const i of cells) if (!g[i]) { const o = options(g, i); if (o.length === 1) { g[i] = o[0]; moved = true; } }
    for (const u of units) for (const d of DIGITS) {
      if (u.some(i => g[i] === d)) continue;
      const spots = u.filter(i => !g[i] && options(g, i).includes(d));
      if (spots.length === 1) { g[spots[0]] = d; moved = true; }
    }
  }
  return g.every(Boolean);
}
function make(target) {
  for (;;) {
    const solution = Array(36).fill(0);
    fill(solution);
    const puzzle = [...solution];
    let givens = 36;
    for (const i of shuffle([...cells])) {
      if (givens === target) break;
      puzzle[i] = 0;
      if (singlesSolve(puzzle)) givens--; else puzzle[i] = solution[i];
    }
    if (givens === target) return { puzzle, solution };
  }
}

const seen = new Set(), out = [];
while (out.length < COUNT) {
  const { puzzle, solution } = make(GIVENS[(out.length + (+process.env.START || 0)) % 7]);
  const p = puzzle.join(''), s = solution.join('');
  if (seen.has(p)) continue;
  if (countSolutions([...puzzle]) !== 1) throw new Error('Not unique: ' + p);
  seen.add(p);
  out.push(Buffer.from(JSON.stringify({ p, s })).toString('base64'));
}
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
writeFileSync(process.env.OUT || new URL('../data/sudoku.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`Wrote ${out.length} puzzles`);

// Builds data/minis.json and data/practice.json from scripts/clues.txt.
// To add puzzles: add "word|clue" lines, then run: node scripts/make-minis.mjs [count]
// This reshuffles the whole calendar, so past minis will change too. New words are also picked
// up automatically, without that, the next time scripts/extend.mjs adds a batch.
import { readFileSync, writeFileSync } from 'node:fs';
const want = +(process.argv[2] || 365), GAP = 12;
const clue = {};
for (const l of readFileSync(new URL('clues.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  const i = l.indexOf('|'); if (i > 0) clue[l.slice(0, i)] = l.slice(i + 1).trim();
}
let s = +process.env.SEED || 42; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const SHAPES = ['##...#.............#...##', '...##....#.....#....##...', '#.......................#', '....#...............#....'];
const by = { 3: [], 4: [], 5: [] }, pre = { 3: new Set(), 4: new Set(), 5: new Set() };
for (const w in clue) { by[w.length].push(w); for (let i = 0; i <= w.length; i++) pre[w.length].add(w.slice(0, i)); }
const all = [];
for (const sh of SHAPES) {
  const rows = [0,1,2,3,4].map(r => [0,1,2,3,4].filter(c => sh[r*5+c] !== '#'));
  const len = [0,1,2,3,4].map(c => rows.filter(r => r.includes(c)).length);
  const go = (r, cols, ws) => {
    if (r === 5) {
      const words = [...ws, ...cols], set = new Set(words);
      if (set.size < 10 || words.some(w => set.has(w + 's'))) return;
      const g = Array(25).fill('#'); rows.forEach((R, y) => R.forEach((c, i) => g[y*5+c] = ws[y][i]));
      all.push({ g: g.join(''), words, a: ws, d: cols }); return;
    }
    next: for (const w of by[rows[r].length]) {
      const c2 = cols.slice();
      for (let i = 0; i < w.length; i++) { const c = rows[r][i]; c2[c] += w[i]; if (!pre[len[c]].has(c2[c])) continue next; }
      go(r + 1, c2, [...ws, w]);
    }
  };
  go(0, ['', '', '', '', ''], []);
}
// Pick day by day: prefer rarely used words, never repeating one within GAP days.
const used = {}, last = {}, out = [], taken = new Set();
// When adding a batch (see extend.mjs), skip every grid that has already been used.
if (process.env.OUT) for (const e of JSON.parse(readFileSync(new URL('../data/minis.json', import.meta.url), 'utf8'))) taken.add(JSON.parse(Buffer.from(e, 'base64')).g);
while (out.length < want) {
  let best, bs = Infinity;
  for (const p of all) {
    if (taken.has(p.g)) continue;
    let sc = rnd() * 2;
    for (const w of p.words) { sc += (used[w] || 0) ** 2; if (w in last && out.length - last[w] <= GAP) sc += 1000; }
    if (sc < bs) { bs = sc; best = p; }
  }
  if (!best) break;
  taken.add(best.g); best.words.forEach(w => { used[w] = (used[w] || 0) + 1; last[w] = out.length; }); out.push(best);
}
const enc = o => Buffer.from(JSON.stringify(o)).toString('base64');
const save = (f, v) => writeFileSync(new URL('../data/' + f, import.meta.url), JSON.stringify(v).replaceAll('",', '",\n') + '\n');
const minis = out.map(p => enc({ g: p.g, a: p.a.map(w => clue[w]), d: p.d.map(w => clue[w]) }));
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(minis)); else save('minis.json', minis);
if (!process.env.OUT) save('practice.json', by[5].map(w => Buffer.from(w).toString('base64')));
let gap = 999; const seen = {}; out.forEach((p, i) => p.words.forEach(w => { if (w in seen) gap = Math.min(gap, i - seen[w]); seen[w] = i; }));
console.log({ possible: all.length, made: out.length, distinctWords: Object.keys(used).length, mostUsed: Math.max(...Object.values(used)), closestRepeatDays: gap });
for (const w in clue) if (new RegExp(`\\b${w}\\b`, 'i').test(clue[w])) console.log('clue contains answer:', w, '|', clue[w]);

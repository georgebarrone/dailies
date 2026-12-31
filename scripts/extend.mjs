// Runs daily on GitHub. When a game has under 60 unplayed days left, adds a fresh batch to the END
// of its data file. Existing entries never move, so past puzzles and saved games stay the same.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moreMovies } from './more-movies.mjs';

const START = Date.UTC(2026, 11, 1), SPARE = 60;
const now = process.env.TODAY ? Date.parse(process.env.TODAY) : Date.now();
const day = Math.floor((now - START) / 864e5);
const file = n => new URL(`../data/${n}.json`, import.meta.url);
const read = n => JSON.parse(readFileSync(file(n), 'utf8'));
const open = e => JSON.parse(Buffer.from(e, 'base64').toString('utf8'));
// What makes two puzzles "the same" in each game.
const GAMES = {
  minis: p => p.g, sudoku: p => p.p, rush: p => p.b,
  lattice: p => [0, 10, 20].map(i => p.s.slice(i, i + 5)).sort().join(),
  circuits: p => p.c.filter(c => c?.a).map(c => c.a).sort().join(),
};
let failed = false;
for (const [name, key] of Object.entries(GAMES)) {
  try {
    const list = read(name), had = list.length;
    if (had - day >= SPARE) { console.log(`${name}: ${had - day} days left`); continue; }
    const tmp = join(mkdtempSync(join(tmpdir(), 'extend-')), 'batch.json');
    execFileSync(process.execPath, [fileURLToPath(new URL(`make-${name}.mjs`, import.meta.url))], { env: { ...process.env, SEED: String(had * 7919 + 13), START: String(had), OUT: tmp }, stdio: 'pipe', timeout: 300000 });
    const seen = new Set(list.map(e => key(open(e))));
    for (const e of JSON.parse(readFileSync(tmp, 'utf8'))) { const k = key(open(e)); if (!seen.has(k)) { seen.add(k); list.push(e); } }
    if (list.length === had) throw new Error('no new puzzles found');
    writeFileSync(file(name), JSON.stringify(list).replaceAll('",', '",\n') + '\n');
    console.log(`${name}: added ${list.length - had}, ${list.length - day} days left`);
  } catch (e) { failed = true; console.error(`${name}: ${e.message}`); }
}
try {
  const m = read('movie'), left = m.days.length - day;
  if (left >= SPARE) console.log(`movie: ${left} days left`);
  else {
    const n = await moreMovies(m, 60);
    writeFileSync(file('movie'), JSON.stringify(m).replaceAll('",', '",\n') + '\n');
    console.log(`movie: added ${n}, ${left + n} days left`);
  }
} catch (e) { failed = true; console.error(`movie: ${e.message}`); }
if (failed) process.exitCode = 1;

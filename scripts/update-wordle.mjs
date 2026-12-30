// Keeps data/wordle.json current: the last year, plus a few days ahead as a safety buffer.
// Answers are base64-encoded only so you don't spoil yourself by glancing at the file.
import { readFile, writeFile } from 'node:fs/promises';
const FILE = new URL('../data/wordle.json', import.meta.url);
const BACK = 365, AHEAD = 7, DAY = 86400000;
let data = {};
try { data = JSON.parse(await readFile(FILE, 'utf8')); } catch {}
const now = Date.now(), iso = t => new Date(t).toISOString().slice(0, 10);
let added = 0, failed = [];
for (let i = -BACK; i <= AHEAD; i++) {
  const date = iso(now + i * DAY);
  // Re-check from yesterday onward, in case an upcoming answer was changed.
  if (data[date] && i < -1) continue;
  try {
    const r = await fetch(`https://www.nytimes.com/svc/wordle/v2/${date}.json`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    if (!/^[a-z]{5}$/.test(j.solution) || j.print_date !== date) throw new Error('unexpected response');
    data[date] = { n: j.days_since_launch, w: Buffer.from(j.solution).toString('base64') };
    added++;
  } catch (e) { failed.push(`${date}: ${e.message}`); }
  await new Promise(r => setTimeout(r, 120));
}
const sorted = Object.fromEntries(Object.entries(data).sort(([a], [b]) => a < b ? -1 : 1));
await writeFile(FILE, JSON.stringify(sorted).replaceAll('},', '},\n') + '\n');
console.log(`${added} fetched, ${failed.length} failed, ${Object.keys(sorted).length} stored`);
if (failed.length) console.log(failed.join('\n'));
if (!data[iso(now)]) { console.error('Today is missing'); process.exit(1); }

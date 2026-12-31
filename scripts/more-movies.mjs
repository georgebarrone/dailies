// Extra Daily Movie puzzles, built from Wikidata facts (public domain, CC0, no key needed).
// Used by extend.mjs once the hand-written films in movies.txt run low.
const words = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const norm = s => words(s).join(' ').replace(/^(the|a|an) /, '');
const SMALL = new Set('a an the of and in on to for at with from is it by film movie'.split(' '));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// One request at a time with a pause between, and wait as long as Wikidata asks when it's busy.
async function call(url, opt = {}) {
  for (let i = 0; ; i++) {
    await sleep(1500);
    let wait = 10 * (i + 1), err;
    try {
      const r = await fetch(url, { ...opt, headers: { ...opt.headers, 'User-Agent': 'puzzle-builder/1.0' }, signal: AbortSignal.timeout(65000) });
      if (r.ok) return await r.json();
      err = new Error(`Wikidata HTTP ${r.status}`); wait = Math.min(120, Math.max(wait, +r.headers.get('retry-after') || 0));
    } catch (e) { err = e; }
    if (i === 4) throw err;
    await sleep(wait * 1000);
  }
}
const ask = async query => (await call('https://query.wikidata.org/sparql', { method: 'POST', headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ query }) }))
  .results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

export async function moreMovies(m, want) {
  const have = m.days.map(d => JSON.parse(Buffer.from(d, 'base64').toString('utf8')));
  const used = have.flatMap(f => [f.t, ...f.alt].map(t => [norm(t), f.y]));
  const isUsed = (t, y) => used.some(([u, v]) => u === norm(t) && Math.abs(v - y) <= 1);
  let pool = [];
  for (const min of [45, 35, 28, 22]) { // Better-known films (more Wikipedia languages) first.
    const rows = await ask(`SELECT ?f ?l (MIN(YEAR(?d)) AS ?y) ?s WHERE { VALUES ?k { wd:Q11424 wd:Q202866 wd:Q29168811 } ?f wdt:P31 ?k; wdt:P364 wd:Q1860; wikibase:sitelinks ?s; wdt:P577 ?d; rdfs:label ?l. FILTER(?s >= ${min}) FILTER(LANG(?l) = "en") } GROUP BY ?f ?l ?s`);
    const once = new Set();
    pool = rows.filter(r => +r.y >= 1960 && !isUsed(r.l, +r.y) && !once.has(r.f) && once.add(r.f)).map(r => ({ id: r.f.split('/').pop(), t: r.l, y: +r.y, s: +r.s }));
    if (pool.length >= want * 2.5) break;
  }
  // Mix eras: take from the best known, in an order that changes with each batch.
  pool.sort((a, b) => b.s - a.s);
  let seed = have.length * 31 + 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = pool.slice(0, Math.max(want * 2, 120)).map(f => [rnd(), f]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  // Full records, in Wikidata's own order: casts are normally listed leads first.
  const get = async (ids, props) => {
    const out = {};
    for (let i = 0; i < ids.length; i += 50) {
      const q = new URLSearchParams({ action: 'wbgetentities', format: 'json', languages: 'en', props, ids: ids.slice(i, i + 50).join('|') });
      Object.assign(out, (await call('https://www.wikidata.org/w/api.php?' + q)).entities);
    }
    return out;
  };
  const films = await get(pick.map(f => f.id), 'claims');
  const id = x => x?.datavalue?.value?.id;
  const claims = (f, p) => (films[f.id]?.claims?.[p] || []).filter(c => c.rank !== 'deprecated' && id(c.mainsnak));
  const USE = { P136: 5, P57: 2, P840: 2, P921: 4, P86: 1, P161: 6 }, need = new Set();
  for (const f of pick) for (const p in USE) for (const c of claims(f, p).slice(0, USE[p])) { need.add(id(c.mainsnak)); if (id(c.qualifiers?.P453?.[0])) need.add(id(c.qualifiers.P453[0])); }
  const names = await get([...need], 'labels'), name = x => names[x]?.labels?.en?.value;
  const stem = w => w.length > 3 ? w.replace(/s$/, '') : w;
  const end = t => t.replace(/\.+$/, '') + '.';
  // If the suggestion list already has this film under a slightly different name or year, use that.
  const known = new Map(m.titles.map(t => { const x = t.match(/^(.*) \((\d{4})\)$/); return [`${norm(x[1])}|${x[2]}`, [x[1], +x[2]]]; }));
  const listed = (t, y) => [0, -1, 1].map(k => known.get(`${norm(t)}|${y + k}`)).find(Boolean);
  let added = 0;
  for (const f of pick) {
    if (added === want) break;
    const [t, y] = listed(f.t, f.y) || [f.t, f.y];
    if (isUsed(t, y)) continue;
    const banned = new Set(words(t).filter(w => !SMALL.has(w)).map(stem));
    const ok = x => x && !words(x).some(w => banned.has(stem(w)));
    const clean = p => claims(f, p).slice(0, USE[p]).map(c => name(id(c.mainsnak))).filter(ok);
    const g = clean('P136').map(x => x.replace(/ films?$| genre$/i, '')).filter(x => !/^(film|feature|based|3d|lgbt)/i.test(x)).slice(0, 3);
    const d = clean('P57'), c = clean('P161'), pl = clean('P840'), tp = clean('P921').slice(0, 3), mu = clean('P86');
    const roles = claims(f, 'P161').slice(0, 4).map(x => name(id(x.qualifiers?.P453?.[0]))).filter(ok).slice(0, 3);
    if (!d.length || c.length < 4 || !g.length || !(pl.length + tp.length)) continue;
    const setting = [pl.length && end(`It is set in ${list(pl)}`), tp.length && end(`Its subjects include ${list(tp)}`)].filter(Boolean).join(' ');
    const blanks = t.split(' ').map(w => { let first = true; return [...w].map(ch => /[\p{L}\p{N}]/u.test(ch) ? (first ? (first = false, ch.toUpperCase()) : '_') : ch).join(''); }).join('   ');
    m.days.push(Buffer.from(JSON.stringify({ t, y, alt: [], c: [
      end(`Genre: ${list(g)}`),
      setting,
      end(`It came out in the ${Math.floor(y / 10) * 10}s${mu.length ? `, with music by ${mu[0]}` : ''}, and ${c[3]} has a supporting role`),
      `${list(d)} directed it, and it was released in ${y}.`,
      end(`The cast includes ${list(c.slice(0, 3))}`),
      `${roles.length ? end(`Characters include ${list(roles)}`) + ' ' : ''}The title: ${blanks}`,
    ] }), 'utf8').toString('base64'));
    used.push([norm(t), y]); added++;
    if (!listed(t, y)) { m.titles.push(`${t} (${y})`); known.set(`${norm(t)}|${y}`, [t, y]); }
  }
  if (!added) throw new Error('no new films found');
  // List the runners-up too, so the answers don't stand out in the suggestions.
  for (const f of pick) if (!listed(f.t, f.y)) { m.titles.push(`${f.t} (${f.y})`); known.set(`${norm(f.t)}|${f.y}`, [f.t, f.y]); }
  m.titles.sort((a, b) => a.localeCompare(b, 'en'));
  return added;
}

const $ = q => document.querySelector(q), view = $('#view'), dlg = $('#dlg');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const MINI_START = '2026-12-01';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const dayNo = s => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5);
const nice = s => new Date(s + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const clock = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

// ---------- saved state ----------
const KEY = 'dailies-v1';
let db = { set: { theme: 'auto', hard: false }, w: {}, m: {}, x: {} };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) db = { ...db, ...s, set: { ...db.set, ...s.set } }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast("Couldn't save progress on this device"); } };
const darkQ = matchMedia('(prefers-color-scheme: dark)');
const theme = () => { const d = db.set.theme === 'dark' || (db.set.theme === 'auto' && darkQ.matches); document.documentElement.classList.toggle('dark', d); $('meta[name=theme-color]').content = d ? '#121316' : '#ffffff'; };
darkQ.addEventListener('change', theme); theme();

// ---------- data ----------
let D = {}, loadedOn = '';
async function load() {
  const get = async f => { const r = await fetch(`data/${f}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };
  const [w, words, m, p] = await Promise.all(['wordle', 'words', 'minis', 'practice'].map(get));
  D = { w, words: new Set(words), m, p }; loadedOn = today();
}

// ---------- extra games ----------
// Each file in games/ exports one game (see games/README.md). A game that fails to load is
// left off the home screen, so it can never take the others down with it.
const EXTRA = ['sudoku', 'lattice', 'circuits', 'rush', 'movie'];
let games = [];
async function loadGames() {
  const got = await Promise.allSettled(EXTRA.map(id => import(`./games/${id}.js`)));
  games = got.filter(g => g.status === 'fulfilled').map(g => g.value.default);
  got.forEach((g, i) => { if (g.status === 'rejected') console.warn('Game not loaded:', EXTRA[i], g.reason); });
  for (const g of games) if (!$(`link[data-g=${g.id}]`)) { const l = el('link', { rel: 'stylesheet', href: `games/${g.id}.css` }); l.dataset.g = g.id; document.head.append(l); }
}
const rec = id => id === 'w' ? db.w : id === 'm' ? db.m : (db.x[id] ||= {});
const files = {};
function extraGame(G, date) {
  if (date < MINI_START || date > today()) return missing('That puzzle isn’t available', 'Pick another day from the archive.');
  const cleanups = [], store = rec(G.id), saved = store[date] ? structuredClone(store[date]) : null;
  let alive = true;
  cleanup = () => { alive = false; cleanups.forEach(f => f()); };
  const ctx = {
    view, el, btn, toast, modal, share, clock, date, saved, isToday: date === today(), label: date === today() ? 'Today' : nice(date),
    index: dayNo(date) - dayNo(MINI_START), closeModal: () => dlg.close(), alive: () => alive,
    json: f => files[f] ||= fetch(`data/${f}.json`, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); }).catch(e => { delete files[f]; throw e; }),
    save: st => { store[date] = structuredClone(st); save(); },
    finish: (st, won) => { st.done = true; st.won = won; st.onDay = date === today(); store[date] = structuredClone(st); save(); },
    onKey: f => { if (alive) { onKey = f; onKey.digits = true; } }, onCleanup: f => cleanups.push(f),
    timer: (st, node) => { st.t ||= 0; node.textContent = clock(st.t); const iv = setInterval(() => { if (st.done) return clearInterval(iv); if (document.hidden || dlg.open) return; st.t++; node.textContent = clock(st.t); if (st.t % 5 === 0) ctx.save(st); }, 1000); cleanups.push(() => { clearInterval(iv); if (!st.done) ctx.save(st); }); },
    endButtons: text => [btn('Share', () => share(text), 'btn main'), btn('Stats', () => stats(G.id)), btn('Past puzzles', () => go('#/archive/' + G.id))],
  };
  view.replaceChildren(el('div', { className: 'veil' }, el('p', { textContent: 'Loading…' })));
  Promise.resolve().then(() => G.play(ctx)).catch(e => { console.error(e); if (alive) missing('Couldn’t load this puzzle', 'Check your connection and try again.'); });
}

// ---------- helpers ----------
let tt; function toast(m, ms = 1700) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }
function modal(...kids) { $('#dlgBody').replaceChildren(...kids); if (!dlg.open) dlg.showModal(); }
dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('.x')) dlg.close(); });
const btn = (label, onclick, cls = 'btn') => el('button', { className: cls, textContent: label, onclick });
const go = h => { dlg.close(); if (location.hash === h) route(); else location.hash = h; };
async function share(text) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); } catch {} return; }
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { toast("Couldn't copy the result"); }
}
let onKey = null, cleanup = null;
// Closing a dialog hands focus back to the button that opened it, which would swallow Enter.
dlg.addEventListener('close', () => document.activeElement?.blur());
document.addEventListener('keydown', e => {
  if (e.target.closest?.('input, select, textarea')) return;
  if (dlg.open || !onKey || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (/^[a-z]$/i.test(k)) document.activeElement?.blur();
  // Let a focused toolbar button keep its own Enter and Space.
  if ((k === 'Enter' || k === ' ') && document.activeElement?.closest('header, .btn, .ic, .clues, .tx')) return;
  if (/^[a-z]$/i.test(k) || (onKey.digits && /^[0-9]$/.test(k)) || ['Enter', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', ' '].includes(k)) {
    if (onKey(k.length === 1 ? k.toLowerCase() : k, e.shiftKey) !== false) e.preventDefault();
  }
});
function keyboard(enter) {
  const kb = el('div', { className: 'kb' }), keys = {};
  ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((r, i) => {
    const row = el('div', { className: 'kr' + (i === 1 ? ' mid' : '') });
    const add = (label, k, cls = 'k', aria) => { const b = el('button', { className: cls, textContent: label, onclick: () => { b.blur(); onKey?.(k); } }); if (aria) b.setAttribute('aria-label', aria); row.append(b); return b; };
    if (i === 2 && enter) add('enter', 'Enter', 'k w');
    for (const c of r) keys[c] = add(c, c);
    if (i === 2) add('⌫', 'Backspace', 'k w', 'Delete');
    kb.append(row);
  });
  return { kb, keys };
}

// ---------- word game ----------
function score(guess, ans) {
  const r = Array(5).fill('n'), left = {};
  for (let i = 0; i < 5; i++) if (guess[i] === ans[i]) r[i] = 'g'; else left[ans[i]] = (left[ans[i]] || 0) + 1;
  for (let i = 0; i < 5; i++) if (r[i] !== 'g' && left[guess[i]] > 0) { r[i] = 'y'; left[guess[i]]--; }
  return r;
}
function hardIssue(guess, prev, ans) {
  const need = {};
  for (const p of prev) {
    const s = score(p, ans), cnt = {};
    for (let i = 0; i < 5; i++) {
      if (s[i] === 'g' && guess[i] !== p[i]) return `${['1st', '2nd', '3rd', '4th', '5th'][i]} letter must be ${p[i].toUpperCase()}`;
      if (s[i] !== 'n') cnt[p[i]] = (cnt[p[i]] || 0) + 1;
    }
    for (const c in cnt) need[c] = Math.max(need[c] || 0, cnt[c]);
  }
  for (const c in need) if (guess.split(c).length - 1 < need[c]) return `Guess must contain ${c.toUpperCase()}`;
  return '';
}
let wordState = null;
function wordGame(date) {
  const practice = !date;
  let ans, game;
  if (practice) { ans = atob(D.p[Math.floor(Math.random() * D.p.length)]); game = { g: [], hard: db.set.hard }; }
  else {
    const e = D.w[date];
    if (!e || date > today()) return missing('That puzzle isn’t available yet', 'The daily update may still be on its way.');
    ans = atob(e.w); game = db.w[date] || { g: [], hard: db.set.hard };
  }
  if (!game.g.length) game.hard = db.set.hard;
  wordState = game;
  let cur = '', busy = false;
  const rows = Array.from({ length: 6 }, () => el('div', { className: 'r' }, ...Array.from({ length: 5 }, () => el('div', { className: 't' }))));
  const { kb, keys } = keyboard(true);
  const after = el('div', { className: 'after' });
  const label = practice ? 'Practice round, not counted in your stats' : date === today() ? '' : nice(date);
  view.replaceChildren(...(label ? [el('p', { className: 'sub', textContent: label })] : []), el('div', { className: 'board' }, el('div', { className: 'rows' }, ...rows)), after, kb);
  const paintKeys = () => { const rank = { n: 1, y: 2, g: 3 }, best = {}; for (const g of game.g) score(g, ans).forEach((s, i) => { if (rank[s] > (rank[best[g[i]]] || 0)) best[g[i]] = s; }); for (const c in best) keys[c].className = 'k ' + best[c]; };
  const paintRow = (i, anim) => { const g = game.g[i], s = score(g, ans); [...rows[i].children].forEach((t, j) => { t.textContent = g[j]; t.className = 't ' + s[j] + (anim ? ' flip' : ''); t.style.animationDelay = anim ? j * 250 + 'ms' : ''; t.setAttribute('aria-label', `${g[j]} ${{ g: 'correct', y: 'wrong spot', n: 'not in word' }[s[j]]}`); }); };
  const paintCur = () => [...rows[game.g.length].children].forEach((t, j) => { t.textContent = cur[j] || ''; t.className = 't' + (cur[j] ? ' f' : '') + (j === cur.length - 1 ? ' pop' : ''); });
  const result = () => {
    const n = practice ? 'Practice' : `Daily Word ${D.w[date].n.toLocaleString()}`;
    return `${n} ${game.won ? game.g.length : 'X'}/6${game.hard ? '*' : ''}\n\n` + game.g.map(g => score(g, ans).map(s => ({ g: '🟩', y: '🟨', n: db.set.theme === 'dark' || document.documentElement.classList.contains('dark') ? '⬛' : '⬜' })[s]).join('')).join('\n');
  };
  const finish = () => {
    after.replaceChildren(btn('Share', () => share(result()), 'btn main'), practice ? btn('New word', () => wordGame()) : btn('Stats', () => stats('w', date)), ...(practice ? [] : [btn('Practice', () => go('#/practice'))]));
    kb.style.display = 'none';
  };
  game.g.forEach((_, i) => paintRow(i)); paintKeys(); if (game.done) finish();
  const no = m => { toast(m); const r = rows[game.g.length]; r.classList.remove('shake'); void r.offsetWidth; r.classList.add('shake'); };
  onKey = k => {
    if (busy || game.done) return false;
    if (/^[a-z]$/.test(k)) { if (cur.length < 5) { cur += k; paintCur(); } return; }
    if (k === 'Backspace') { cur = cur.slice(0, -1); paintCur(); return; }
    if (k !== 'Enter') return false;
    if (cur.length < 5) return no('Not enough letters');
    if (cur !== ans && !D.words.has(cur)) return no('Not in word list');
    if (game.hard) { const h = hardIssue(cur, game.g, ans); if (h) return no(h); }
    const i = game.g.length; game.g.push(cur); cur = '';
    if (game.g[i] === ans) game.done = game.won = true; else if (game.g.length === 6) { game.done = true; game.won = false; }
    if (!practice) { if (game.done) game.onDay = date === today(); db.w[date] = game; save(); }
    busy = true; paintRow(i, true);
    const here = view.firstChild;
    setTimeout(() => {
      if (view.firstChild !== here) return;
      busy = false; paintKeys();
      if (!game.done) return;
      if (game.won) { toast(['Genius', 'Magnificent', 'Impressive', 'Splendid', 'Great', 'Phew'][i], 2200); [...rows[i].children].forEach((t, j) => { t.className = t.className.replace('flip', 'bounce'); t.style.animationDelay = j * 90 + 'ms'; }); }
      else toast(ans.toUpperCase(), 5000);
      finish();
      if (!practice) setTimeout(() => { if (view.firstChild === here && !dlg.open) stats('w', date); }, 2300);
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 1550);
  };
}

// ---------- mini crossword ----------
const miniIndex = date => dayNo(date) - dayNo(MINI_START);
function miniGame(date) {
  const ix = miniIndex(date);
  if (ix < 0 || date > today()) return missing('That mini isn’t available', 'Pick another day from the archive.');
  const P = JSON.parse(atob(D.m[ix % D.m.length])), sol = P.g;
  const game = db.m[date] || { f: ' '.repeat(25), t: 0, bad: [], rev: [] };
  const f = [...game.f], bad = new Set(game.bad), rev = new Set(game.rev);
  // Slots and numbering
  const open = i => sol[i] !== '#', S = [], num = {}; let n = 0;
  for (let i = 0; i < 25; i++) if (open(i)) {
    const a = i % 5 === 0 || !open(i - 1), d = i < 5 || !open(i - 5);
    if (a || d) num[i] = ++n;
    if (a) { const c = []; for (let j = i; j < Math.floor(i / 5) * 5 + 5 && open(j); j++) c.push(j); S.push({ dir: 'a', n, c }); }
    if (d) { const c = []; for (let j = i; j < 25 && open(j); j += 5) c.push(j); S.push({ dir: 'd', n, c }); }
  }
  const A = S.filter(s => s.dir === 'a'), Dn = S.filter(s => s.dir === 'd');
  A.forEach(s => s.clue = P.a[Math.floor(s.c[0] / 5)]); Dn.forEach(s => s.clue = P.d[s.c[0] % 5]);
  const list = [...A, ...Dn];
  let cur = A[0].c[0], dir = 'a', running = false, timer;
  const slot = () => list.find(s => s.dir === dir && s.c.includes(cur));
  const persist = () => { game.f = f.join(''); game.bad = [...bad]; game.rev = [...rev]; db.m[date] = game; save(); };
  const time = el('span', { className: 'time', textContent: clock(game.t) });
  const tick = () => { if (running && !document.hidden && !dlg.open) { game.t++; time.textContent = clock(game.t); if (game.t % 5 === 0) persist(); } };
  const start = () => {
    const cells = [];
    const grid = el('div', { className: 'grid' });
    for (let i = 0; i < 25; i++) {
      if (!open(i)) { grid.append(el('div', { className: 'cell b' })); continue; }
      const b = el('button', { className: 'cell', onclick: () => { if (cur === i) dir = dir === 'a' ? 'd' : 'a'; cur = i; paint(); b.blur(); } }, ...(num[i] ? [el('i', { textContent: num[i] })] : []), el('span'));
      cells[i] = b; grid.append(b);
    }
    const jump = s => { dir = s.dir; cur = s.c.find(i => f[i] === ' ') ?? s.c[0]; paint(); };
    const clues = el('div', { className: 'clues' }); const cb = new Map();
    for (const [h, L] of [['Across', A], ['Down', Dn]]) { clues.append(el('h2', { textContent: h })); L.forEach(s => { const b = el('button', { onclick: () => { jump(s); b.blur(); } }, el('b', { textContent: s.n }), s.clue); cb.set(s, b); clues.append(b); }); }
    const step = d => jump(list[(list.indexOf(slot()) + d + list.length) % list.length]);
    const text = el('button', { className: 'tx', onclick: () => { dir = dir === 'a' ? 'd' : 'a'; paint(); } });
    const ic = (t, l, d) => { const b = btn(t, () => { step(d); b.blur(); }, 'ic'); b.setAttribute('aria-label', l); return b; };
    const { kb } = keyboard(false), after = el('div', { className: 'after' });
    const help = btn('Help', () => modal(el('h2', { textContent: 'Need a hand?' }), el('p', { className: 'sub', style: 'text-align:left', textContent: 'Reveals are marked in your result.' }), el('div', { className: 'dbtns' },
      btn('Check word', () => assist('check', slot().c)), btn('Check puzzle', () => assist('check', cells.keys())), btn('Reveal square', () => assist('rev', [cur])), btn('Reveal word', () => assist('rev', slot().c)), btn('Reveal puzzle', () => assist('rev', cells.keys())))));
    const cbar = el('div', { className: 'cbar' }, ic('‹', 'Previous clue', -1), text, ic('›', 'Next clue', 1));
    view.replaceChildren(el('div', { className: 'mbar' }, el('span', { textContent: date === today() ? 'Today' : nice(date) }), time, help), el('div', { className: 'mini' }, el('div', { className: 'gwrap' }, grid), clues), cbar, after, kb);
    function paint() {
      const s = slot();
      cells.forEach((b, i) => { b.lastChild.textContent = f[i].trim(); b.className = 'cell' + (s.c.includes(i) && !game.done ? ' wd' : '') + (i === cur && !game.done ? ' cur' : '') + (bad.has(i) ? ' bad' : '') + (rev.has(i) ? ' rev' : ''); b.setAttribute('aria-label', `Row ${Math.floor(i / 5) + 1}, column ${i % 5 + 1}, ${f[i].trim() || 'blank'}`); });
      cb.forEach((b, x) => b.classList.toggle('on', x === s && !game.done));
      text.replaceChildren(el('b', { textContent: `${s.n}${dir === 'a' ? 'A' : 'D'}  ` }), s.clue);
    }
    function finish() {
      running = false; kb.style.display = cbar.style.display = 'none'; help.style.visibility = 'hidden';
      after.replaceChildren(btn('Share', () => share(`Daily Mini ${date}\n${rev.size ? 'Finished with help' : 'Solved'} in ${clock(game.t)}`), 'btn main'), btn('Stats', () => stats('m', date)), btn('Archive', () => go('#/archive/m'))); paint();
    }
    function checkDone() {
      if (game.done || f.some((c, i) => open(i) && c === ' ')) return persist();
      if (f.some((c, i) => open(i) && c !== sol[i])) { persist(); return toast('Almost! Something isn’t right'); }
      game.done = true; game.onDay = date === today(); game.helped = rev.size > 0; persist(); finish(); toast(`${game.helped ? 'Finished' : 'Solved'} in ${clock(game.t)}`, 2600);
      cells.forEach((b, i) => { b.classList.add('bounce'); b.style.animationDelay = (i % 5 + Math.floor(i / 5)) * 60 + 'ms'; });
    }
    function assist(kind, ids) {
      dlg.close(); let wrong = 0, any = 0;
      for (const i of [...ids]) { if (!open(i) || !cells[i]) continue;
        if (kind === 'rev') { if (f[i] !== sol[i]) { f[i] = sol[i]; rev.add(i); } bad.delete(i); }
        else if (f[i] !== ' ') { any++; if (f[i] !== sol[i]) { bad.add(i); wrong++; } } }
      paint(); if (kind === 'check') { persist(); toast(!any ? 'Nothing to check yet' : wrong ? `${wrong} wrong` : 'Looking good'); } else checkDone();
    }
    onKey = (k, shift) => {
      if (game.done) return false;
      const s = slot(), p = s.c.indexOf(cur);
      if (/^[a-z]$/.test(k)) {
        const was = f[cur]; if (!rev.has(cur)) { f[cur] = k; bad.delete(cur); }
        const next = was === ' ' ? s.c.slice(p + 1).find(i => f[i] === ' ') ?? s.c.find(i => f[i] === ' ') : s.c[p + 1];
        if (next !== undefined) cur = next;
        else { const at = list.indexOf(s), o = [...list.slice(at + 1), ...list.slice(0, at)].find(x => x.c.some(i => f[i] === ' ')); if (o) { dir = o.dir; cur = o.c.find(i => f[i] === ' '); } else if (p < s.c.length - 1) cur = s.c[p + 1]; }
        paint(); return checkDone();
      }
      if (k === 'Backspace') { if (f[cur] === ' ' || rev.has(cur)) { if (p > 0) cur = s.c[p - 1]; else { const q = list[(list.indexOf(s) - 1 + list.length) % list.length]; dir = q.dir; cur = q.c.at(-1); } } if (!rev.has(cur)) { f[cur] = ' '; bad.delete(cur); } paint(); return persist(); }
      if (k === 'Tab' || k === 'Enter') return step(shift ? -1 : 1);
      if (k === ' ') { dir = dir === 'a' ? 'd' : 'a'; return paint(); }
      const [ax, d] = { ArrowLeft: ['a', -1], ArrowRight: ['a', 1], ArrowUp: ['d', -5], ArrowDown: ['d', 5] }[k];
      if (ax !== dir) dir = ax;
      else { const t = cur + d; if (t >= 0 && t < 25 && open(t) && (ax === 'd' || Math.floor(t / 5) === Math.floor(cur / 5))) cur = t; }
      paint();
    };
    paint(); if (game.done) finish(); else { running = true; timer = setInterval(tick, 1000); }
  };
  cleanup = () => { clearInterval(timer); if (running) persist(); running = false; };
  if (game.done) return start();
  view.replaceChildren(el('div', { className: 'veil' }, el('h2', { textContent: date === today() ? 'Today’s mini' : nice(date) }), el('p', { textContent: game.t ? `Paused at ${clock(game.t)}` : 'The timer starts when you do.' }), btn(game.t ? 'Resume' : 'Start', start, 'btn main')));
}

// ---------- stats ----------
function streaks(rec, ok) {
  const days = Object.keys(rec).filter(d => rec[d].onDay && ok(rec[d])).map(dayNo).sort((a, b) => a - b);
  let best = 0, run = 0, prev; for (const d of days) { run = d === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return { cur: prev >= dayNo(today()) - 1 ? run : 0, best };
}
const nums = a => el('div', { className: 'nums' }, ...a.map(([v, l]) => el('div', {}, el('b', { textContent: v }), el('span', { textContent: l }))));
function stats(kind = 'w') {
  const wg = Object.values(db.w).filter(g => g.done && g.onDay), won = wg.filter(g => g.won), s = streaks(db.w, g => g.won);
  const mg = Object.values(db.m).filter(g => g.done && g.onDay), clean = mg.filter(g => !g.helped), ms = streaks(db.m, g => g.done);
  const dist = [1, 2, 3, 4, 5, 6].map(n => won.filter(g => g.g.length === n).length), mx = Math.max(1, ...dist), last = db.w[today()];
  const W = [el('h3', { textContent: 'Daily Word' }), nums([[wg.length, 'Played'], [wg.length ? Math.round(won.length / wg.length * 100) + '%' : '–', 'Won'], [s.cur, 'Streak'], [s.best, 'Best streak']]),
    el('h3', { textContent: 'Guesses' }), ...dist.map((c, i) => { const b = el('div', { textContent: c }); b.style.width = c / mx * 100 + '%'; if (last?.won && last.g.length === i + 1) b.className = 'g'; return el('div', { className: 'bar' }, el('span', { textContent: i + 1 }), b); })];
  const M = [el('h3', { textContent: 'Daily Mini' }), nums([[mg.length, 'Finished'], [clean.length ? clock(Math.min(...clean.map(g => g.t))) : '–', 'Best time'], [clean.length ? clock(Math.round(clean.reduce((t, g) => t + g.t, 0) / clean.length)) : '–', 'Average'], [ms.cur, 'Streak']])];
  const X = games.map(G => {
    const g = Object.values(rec(G.id)).filter(x => x.done && x.onDay), z = streaks(rec(G.id), x => x.won);
    return [G.id, [el('h3', { textContent: G.name }), nums([[g.length, 'Played'], [g.length ? Math.round(g.filter(x => x.won).length / g.length * 100) + '%' : '–', 'Won'], [z.cur, 'Streak'], [(g.length && G.best?.(g)) || '–', G.bestLabel || 'Best']])]];
  });
  const all = [['w', W], ['m', M], ...X].sort((a, b) => (b[0] === kind) - (a[0] === kind)).flatMap(a => a[1]);
  modal(el('h2', { textContent: 'Your stats' }), ...all, el('p', { className: 'sub', textContent: 'Only puzzles finished on their own day count.' }));
}
$('#bStats').onclick = () => stats(location.hash.split('/').find(p => p === 'm' || games.some(g => g.id === p)) || 'w');
$('#bSet').onclick = () => {
  const hard = el('input', { type: 'checkbox', checked: db.set.hard, onchange: () => {
    const g = location.hash.startsWith('#/w') || location.hash === '#/practice' ? wordState : null;
    if (hard.checked && g?.g.length && !g.done && !g.hard) { hard.checked = false; return toast('Hard mode can only start before your first guess'); }
    db.set.hard = hard.checked; if (g && !g.done) g.hard = hard.checked; save(); } });
  const th = el('select', { onchange: () => { db.set.theme = th.value; save(); theme(); } }, ...[['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']].map(([value, textContent]) => el('option', { value, textContent })));
  th.value = db.set.theme;
  modal(el('h2', { textContent: 'Settings' }), el('label', { className: 'opt' }, el('span', {}, 'Hard mode', el('small', { textContent: 'Revealed hints must be used in later guesses' })), hard), el('label', { className: 'opt' }, 'Appearance', th));
};

// ---------- home, archive, routing ----------
const ART = {
  w: '<svg viewBox="0 0 64 64"><rect width="30" height="30" rx="4" fill="#4f9a56"/><rect x="34" width="30" height="30" rx="4" fill="#747880"/><rect y="34" width="30" height="30" rx="4" fill="#b8942f"/><rect x="34" y="34" width="30" height="30" rx="4" fill="#4f9a56"/></svg>',
  m: '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="6" fill="#3f87c6"/><g fill="#fff"><path d="M23 4h18v18H23zM4 23h18v18H4zM23 23h18v18H23zM42 23h18v18H42zM23 42h18v18H23z"/></g></svg>' };
function home() {
  const t = today(), w = db.w[t], m = db.m[t];
  const card = (id, art, name, sub) => {
    const c = el('button', { className: 'card', onclick: () => go(`#/${id}/${t}`) }); c.innerHTML = art; c.append(el('b', { textContent: name }), el('span', { textContent: sub }));
    const past = el('button', { className: 'past', textContent: 'Past', onclick: () => go('#/archive/' + id) }); past.setAttribute('aria-label', `Past puzzles: ${name}`);
    return el('div', { className: 'item' }, c, past);
  };
  view.replaceChildren(el('div', { className: 'home' }, el('p', { className: 'date', textContent: nice(t) }),
    card('w', ART.w, 'Daily Word', w?.done ? (w.won ? `Solved in ${w.g.length}` : 'Better luck tomorrow') : w ? `${w.g.length} of 6 guesses used` : 'Six tries, five letters'),
    card('m', ART.m, 'Daily Mini', m?.done ? `Finished in ${clock(m.t)}` : m ? `Paused at ${clock(m.t)}` : 'A quick 5×5 crossword'),
    ...games.map(G => { const st = rec(G.id)[t]; return card(G.id, G.art, G.name, st?.done ? G.summary(st, clock) : st ? 'In progress' : G.tagline); }),
    el('div', { className: 'links' }, btn('Practice words', () => go('#/practice')), btn('Stats', () => stats()))));
}
function archive(kind) {
  const first = kind === 'w' ? Object.keys(D.w)[0] : MINI_START, last = today(), log = rec(kind);
  let [y, mo] = last.split('-').map(Number);
  const draw = () => {
    const ym = `${y}-${String(mo).padStart(2, '0')}`, lead = new Date(y, mo - 1, 1).getDay(), cnt = new Date(y, mo, 0).getDate();
    const move = d => () => { mo += d; if (!mo) { mo = 12; y--; } if (mo > 12) { mo = 1; y++; } draw(); };
    const p = btn('‹', move(-1), 'ic'), nx = btn('›', move(1), 'ic'); p.setAttribute('aria-label', 'Previous month'); nx.setAttribute('aria-label', 'Next month');
    p.style.visibility = ym > first.slice(0, 7) ? '' : 'hidden'; nx.style.visibility = ym < last.slice(0, 7) ? '' : 'hidden';
    const days = el('div', { className: 'days' }, ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => el('span', { textContent: x })), ...Array.from({ length: lead }, () => el('i')));
    for (let d = 1; d <= cnt; d++) { const ds = `${ym}-${String(d).padStart(2, '0')}`, g = log[ds], ok = ds >= first && ds <= last && (kind !== 'w' || D.w[ds]);
      const st = !g ? '' : !g.done ? ' part' : kind !== 'm' && !g.won ? ' lost' : ' won';
      const b = el('button', { className: 'day' + st + (ds === last ? ' now' : ''), textContent: d, disabled: !ok, onclick: () => go(`#/${kind}/${ds}`) }); b.setAttribute('aria-label', nice(ds) + ({ ' part': ', in progress', ' lost': ', not solved', ' won': ', solved' }[st] || '')); days.append(b); }
    const lg = (c, t) => { const i = el('i'); i.style.background = `var(--${c})`; return el('span', {}, i, t); };
    view.replaceChildren(el('div', { className: 'cal' }, el('div', { className: 'calh' }, p, el('b', { textContent: new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) }), nx), days, el('div', { className: 'key' }, lg('g', 'Solved'), lg('y', 'Started'), ...(kind !== 'm' ? [lg('n', 'Missed')] : []))));
  }; draw();
}
function missing(h, p) { view.replaceChildren(el('div', { className: 'veil' }, el('h2', { textContent: h }), el('p', { textContent: p }), btn('Try again', () => boot(), 'btn main'))); }
let shownDay = '';
function route() {
  cleanup?.(); cleanup = onKey = wordState = null; shownDay = today();
  const [, a, b] = location.hash.split('/'); const isDate = /^\d{4}-\d\d-\d\d$/.test(b || '');
  $('#back').style.visibility = a ? '' : 'hidden';
  const G = games.find(g => g.id === a), AG = games.find(g => g.id === b);
  $('#title').textContent = G ? G.name : { w: 'Daily Word', practice: 'Practice', m: 'Daily Mini', archive: AG ? 'Past: ' + AG.name : b === 'm' ? 'Past minis' : 'Past words' }[a] || 'Dailies';
  if (a === 'w' && isDate) wordGame(b); else if (a === 'm' && isDate) miniGame(b); else if (a === 'practice') wordGame(); else if (a === 'archive') archive(b === 'm' || AG ? b : 'w'); else if (G && isDate) extraGame(G, b); else home();
}
$('#back').onclick = () => go('#/');
addEventListener('hashchange', () => { if (D.w) route(); });
async function boot() { try { await Promise.all([load(), loadGames()]); route(); } catch { missing('Couldn’t load the puzzles', 'Check your connection and try again.'); } }
// A home-screen app can stay open for days, so refresh when it comes back on a new date.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  if (D.w && loadedOn !== today()) { try { await load(); } catch {} }
  if (D.w && shownDay !== today() && !location.hash.replace('#/', '')) route();
});
addEventListener('pagehide', () => { if (view.querySelector('.grid')) save(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();

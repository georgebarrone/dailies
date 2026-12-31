// Word Rush: a daily 4x4 letter grid, 90 seconds. Boards come from scripts/make-rush.mjs.
// Saved state: { end: absolute finish time in ms, f: [words found] }. A 'q' tile reads "Qu".
const LENGTH = 90_000;
const points = w => [0, 0, 0, 100, 400, 800, 1400, 1800][w.length] ?? 2200;
const total = list => list.reduce((s, w) => s + points(w), 0);
const num = n => n.toLocaleString('en-US');
const plural = n => `${n} ${n === 1 ? 'word' : 'words'}`;
const face = c => c === 'q' ? 'Qu' : c.toUpperCase();
const near = (i, j) => i !== j && Math.abs(i % 4 - j % 4) < 2 && Math.abs((i >> 2) - (j >> 2)) < 2;

// Any run of touching, unused tiles that spells text. A trailing "q" may match half a Qu tile.
function findPath(b, text) {
  const path = [];
  const walk = at => {
    if (at >= text.length) return true;
    for (let i = 0; i < 16; i++) {
      const t = b[i] === 'q' ? 'qu' : b[i], rest = text.slice(at, at + t.length);
      if (!t.startsWith(rest) || path.includes(i) || (path.length && !near(path.at(-1), i))) continue;
      path.push(i);
      if (walk(at + t.length)) return true;
      path.pop();
    }
    return false;
  };
  return walk(0) ? path : null;
}

async function play(ctx) {
  const { el, btn } = ctx;
  const all = await ctx.json('rush');
  if (!ctx.alive()) return;
  const { b, w } = JSON.parse(atob(all[ctx.index % all.length]));
  const valid = new Set(w);
  let state = ctx.saved;
  let round = null; // the board now being played: { key(k), tick() }

  const root = el('div', { className: 'g-rush' });
  ctx.view.replaceChildren(root);
  ctx.onKey(k => round ? round.key(k) : false);

  const tick = () => round?.tick();
  const iv = setInterval(tick, 200);
  document.addEventListener('visibilitychange', tick);
  ctx.onCleanup(() => { clearInterval(iv); document.removeEventListener('visibilitychange', tick); round = null; });

  function intro() {
    round = null;
    root.replaceChildren(el('div', { className: 'veil' },
      el('h2', { textContent: 'Word Rush' }),
      el('p', { textContent: 'Make as many words as you can in 90 seconds.' }),
      el('ul', {},
        el('li', { textContent: 'Drag through touching letters, diagonals included.' }),
        el('li', { textContent: 'Each tile once per word. Three letters or more.' }),
        el('li', { textContent: 'Or tap letters, then tap the last one again. Or type and press Enter.' }),
        el('li', { textContent: 'Longer words score far more.' })),
      el('p', { className: 'sub', textContent: 'The clock keeps running if you leave.' }),
      btn('Start', () => { state = { end: Date.now() + LENGTH, f: [] }; ctx.save(state); board(false); }, 'btn main')));
  }

  function finishRound() {
    round = null;
    if (!state.done) ctx.finish(state, state.f.length > 0);
    result();
  }

  function result() {
    round = null;
    const found = [...state.f].sort((x, y) => y.length - x.length || x.localeCompare(y));
    const got = new Set(found);
    const missed = w.filter(x => !got.has(x)).sort((x, y) => y.length - x.length || x.localeCompare(y)).slice(0, 10);
    const list = words => el('ul', { className: 'list' }, ...words.map(x => el('li', {}, el('span', { textContent: x }), el('b', { textContent: num(points(x)) }))));
    const score = total(found);
    const share = `Word Rush ${ctx.date}\n${num(score)} points · ${plural(found.length)}`;
    root.replaceChildren(
      el('div', { className: 'end' },
        el('p', { className: 'sub', textContent: ctx.label }),
        el('h2', { textContent: `${num(score)} points` }),
        el('p', { textContent: `${plural(found.length)} found out of ${w.length}` }),
        ...(found.length ? [el('h3', { textContent: 'Your words' }), list(found)] : []),
        ...(missed.length ? [el('h3', { textContent: 'Best words you missed' }), list(missed)] : [])),
      el('div', { className: 'after' }, ...ctx.endButtons(share), btn('Train on this board', () => board(true))));
  }

  function board(training) {
    const found = training ? [] : state.f;
    let sel = [];      // tiles picked by tapping
    let typed = '';    // letters from the keyboard
    let drag = null;   // the pointer now down
    let flashTimer;

    const scoreNode = el('b'), countNode = el('b'), time = el('b', { className: 'time' });
    const word = el('div', { className: 'word' }), note = el('div', { className: 'note' });
    note.setAttribute('role', 'status');
    const chips = el('div', { className: 'chips' });
    const tiles = [...b].map((c, i) => {
      const t = el('button', { className: 'tile' }, el('span', { textContent: face(c) }));
      t.setAttribute('aria-label', `${face(c)}, row ${(i >> 2) + 1}, column ${i % 4 + 1}`);
      // detail is 0 only when a key or assistive tech presses the button; pointers are handled below.
      t.onclick = e => { if (e.detail === 0 && live()) { typed = ''; const next = tapped(i); if (next) { sel = next; show(sel); } else submitTaps(); } };
      return t;
    });
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'), line = document.createElementNS(NS, 'polyline');
    svg.setAttribute('viewBox', '0 0 4 4'); svg.setAttribute('aria-hidden', 'true'); svg.append(line);
    const grid = el('div', { className: 'letters' }, ...tiles);
    grid.append(svg);

    const stat = (label, node) => el('span', {}, el('small', { textContent: label }), node);
    root.replaceChildren(
      el('div', { className: 'mbar' }, stat('Score', scoreNode), stat('Words', countNode), training ? el('span', { textContent: 'No clock' }) : stat('Time', time)),
      ...(training ? [el('p', { className: 'sub', textContent: 'Training · nothing is saved' })] : []),
      el('div', { className: 'say' }, word, note),
      el('div', { className: 'stage' }, grid),
      chips,
      ...(training ? [el('div', { className: 'after' }, btn('Back to result', result, 'btn main'))] : []));

    const live = () => {
      if (!training && Date.now() >= state.end) { finishRound(); ctx.toast('Time!'); return false; }
      return true;
    };
    const totals = () => {
      scoreNode.textContent = num(total(found));
      countNode.textContent = found.length;
      chips.replaceChildren(...[...found].reverse().map(x => el('span', { textContent: x })));
    };
    const spell = path => path.map(i => b[i] === 'q' ? 'qu' : b[i]).join('');
    // Highlight a path, draw its line and preview the word.
    function show(path, text = spell(path)) {
      clearTimeout(flashTimer);
      tiles.forEach((t, i) => t.className = 'tile' + (path.includes(i) ? ' on' : '') + (i === path.at(-1) ? ' last' : ''));
      line.setAttribute('points', path.map(i => `${i % 4 + .5},${(i >> 2) + .5}`).join(' '));
      grid.dataset.res = '';
      word.textContent = text.toUpperCase();
      if (text) { note.textContent = ''; note.className = 'note'; }
    }
    function judge(text, path) {
      const [kind, message] = text.length < 3 ? ['bad', '✕ Too short']
        : found.includes(text) ? ['old', '↻ Already found']
        : valid.has(text) ? ['good', `✓ +${num(points(text))}`]
        : ['bad', path ? '✕ Not a word' : '✕ Not on the board'];
      if (kind === 'good') { found.push(text); if (!training) ctx.save(state); totals(); }
      show(path || [], '');
      word.textContent = text.toUpperCase();
      note.textContent = message; note.className = 'note ' + kind;
      grid.dataset.res = kind;
      flashTimer = setTimeout(() => show([]), 450);
    }

    // Where tapping tile i leads from the tapped path; null means "submit it".
    const tapped = i => {
      if (i === sel.at(-1)) return null;
      if (sel.includes(i)) return sel.slice(0, sel.indexOf(i) + 1);
      return sel.length && near(sel.at(-1), i) ? [...sel, i] : [i];
    };
    function submitTaps() {
      const path = sel; sel = [];
      if (path.length > 1) judge(spell(path), path); else show([]); // a lone tile tapped twice is just put down
    }

    // Pointer position in tile units: (0,0) top left, (4,4) bottom right.
    const spot = e => { const r = grid.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 4, (e.clientY - r.top) / r.height * 4]; };
    const tileAt = (x, y) => x >= 0 && x < 4 && y >= 0 && y < 4 ? Math.floor(y) * 4 + Math.floor(x) : -1;
    function enter(i) {
      const path = drag.path || [drag.start];
      if (i === path.at(-1)) return;
      if (i === path.at(-2)) path.pop();
      else if (!path.includes(i) && near(path.at(-1), i)) path.push(i);
      else return;
      drag.path = path; sel = []; show(path);
    }
    function moveTo(e) {
      const [x, y] = spot(e), [px, py] = drag.at;
      // Walk the line since the last event so a fast swipe can't jump over a tile.
      const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / .1));
      for (let s = 1; s <= steps; s++) {
        const cx = px + (x - px) * s / steps, cy = py + (y - py) * s / steps, i = tileAt(cx, cy);
        // Only the middle counts, so diagonals don't clip the neighbouring tiles.
        if (i >= 0 && Math.hypot(cx % 1 - .5, cy % 1 - .5) <= .38) enter(i);
      }
      drag.at = [x, y];
    }
    grid.onpointerdown = e => {
      e.preventDefault();
      if (drag || e.button > 0 || !live()) return;
      const at = spot(e), i = tileAt(...at);
      if (i < 0) return;
      grid.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, start: i, at, path: null };
      typed = '';
      show(tapped(i) || sel);
    };
    grid.onpointermove = e => { if (drag?.id === e.pointerId && live()) moveTo(e); };
    grid.onpointerup = e => {
      if (drag?.id !== e.pointerId || !live()) return;
      moveTo(e);
      const { path, start } = drag;
      drag = null;
      if (path) { if (path.length > 1) judge(spell(path), path); else show([]); } // slid back to the start: cancel
      else { const next = tapped(start); if (next) { sel = next; show(sel); } else submitTaps(); }
    };
    grid.onpointercancel = grid.onlostpointercapture = e => { if (drag?.id === e.pointerId) { drag = null; show(sel); } };
    grid.oncontextmenu = e => e.preventDefault();

    round = {
      tick() {
        if (training || !live()) return;
        const left = Math.ceil((state.end - Date.now()) / 1000);
        time.textContent = ctx.clock(left);
        time.classList.toggle('low', left <= 10);
      },
      key(k) {
        if (!/^[a-z]$/.test(k) && k !== 'Enter' && k !== 'Backspace') return false;
        if (drag || !live()) return;
        if (k === 'Enter') {
          if (typed) { const text = typed; typed = ''; judge(text, findPath(b, text)); }
          else if (sel.length) submitTaps();
          return;
        }
        if (k === 'Backspace') {
          if (!typed) { sel = sel.slice(0, -1); return show(sel); }
          typed = typed.endsWith('qu') ? typed.slice(0, -2) : typed.slice(0, -1);
        } else {
          // Nothing on a 4x4 board is longer than this.
          if (typed.length >= 17) return;
          sel = []; typed += k;
        }
        show(findPath(b, typed) || [], typed);
      },
    };
    totals();
    show([]);
    round.tick();
  }

  if (!state) intro();
  else if (state.done) result();
  else if (Date.now() >= state.end) finishRound(); // time ran out while away
  else board(false);
}

export default {
  id: 'rush',
  name: 'Word Rush',
  tagline: '90-second word hunt',
  art: '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#d9702e"/><g fill="#fff"><circle cx="16" cy="16" r="7"/><circle cx="32" cy="16" r="7" opacity=".45"/><circle cx="48" cy="16" r="7" opacity=".45"/><circle cx="16" cy="32" r="7" opacity=".45"/><circle cx="32" cy="32" r="7"/><circle cx="48" cy="32" r="7"/><circle cx="16" cy="48" r="7" opacity=".45"/><circle cx="32" cy="48" r="7" opacity=".45"/><circle cx="48" cy="48" r="7"/></g><path d="M16 16 32 32H48V48" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  summary: st => `${num(total(st.f))} points · ${plural(st.f.length)}`,
  best: list => num(Math.max(...list.map(st => total(st.f)))),
  bestLabel: 'Best score',
  play,
};

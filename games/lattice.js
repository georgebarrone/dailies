// Daily Lattice: swap letters until all six words in the lattice are spelled.
const SWAPS = 15, PAR = 10;
const HOLE = i => Math.floor(i / 5) % 2 === 1 && (i % 5) % 2 === 1;
const LINES = [0, 2, 4].flatMap(n => [[0, 1, 2, 3, 4].map(k => n * 5 + k), [0, 1, 2, 3, 4].map(k => k * 5 + n)]);
const SAY = { g: 'right place', y: 'belongs elsewhere in this word', n: 'not needed in this word' };

// Colour of every square: 'g', 'y', 'n', or '' for a hole. Duplicates count per word as in
// Wordle; a crossing square is yellow if either of its words needs the letter.
export function colour(solution, current) {
  const out = Array.from({ length: 25 }, (_, i) => HOLE(i) ? '' : current[i] === solution[i] ? 'g' : 'n');
  for (const line of LINES) {
    const left = {};
    for (const i of line) if (current[i] !== solution[i]) left[solution[i]] = (left[solution[i]] || 0) + 1;
    for (const i of line) if (current[i] !== solution[i] && left[current[i]] > 0) { out[i] = 'y'; left[current[i]]--; }
  }
  return out;
}

const starsFor = st => st.won ? Math.max(0, Math.min(5, SWAPS - st.n)) : 0;
const starText = n => '★'.repeat(n) + '☆'.repeat(5 - n);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function shareText(ctx, st, solution) {
  const dark = document.documentElement.classList.contains('dark');
  const square = { g: '🟩', y: '🟨', n: dark ? '⬛' : '⬜', '': '\u3000' };
  const cells = colour(solution, st.g).map(c => square[c]);
  const grid = [0, 5, 10, 15, 20].map(i => cells.slice(i, i + 5).join('')).join('\n');
  return `Daily Lattice ${ctx.date} ${st.won ? starText(starsFor(st)) : 'X'}\n\n${grid}`;
}

export default {
  id: 'lattice',
  name: 'Daily Lattice',
  tagline: 'Swap tiles, fix six words',
  art: '<svg viewBox="0 0 64 64"><g fill="#4f9a56"><path d="M4 4h16v16H4zM44 4h16v16H44zM24 24h16v16H24zM4 44h16v16H4z"/></g><g fill="#b8942f"><path d="M24 4h16v16H24zM4 24h16v16H4zM44 44h16v16H44z"/></g><g fill="#747880"><path d="M44 24h16v16H44zM24 44h16v16H24z"/></g></svg>',
  summary: st => st.won ? `Solved, ${plural(starsFor(st), 'star')}` : 'Not solved',
  best: list => `${Math.max(0, ...list.map(starsFor))}★`,
  bestLabel: 'Best stars',

  async play(ctx) {
    const data = await ctx.json('lattice');
    if (!ctx.alive()) return;
    const { s: solution, p } = JSON.parse(atob(data[ctx.index % data.length]));
    const st = ctx.saved ? { ...ctx.saved } : { g: p, n: 0 };
    const { el } = ctx;
    const tiles = [];
    let picked = null, drag = null, noClick = false;

    const status = el('p', { className: 'status' });
    status.setAttribute('role', 'status');
    const after = el('div', { className: 'end' });
    const grid = el('div', { className: 'lat' });

    const paint = () => {
      const lost = st.done && !st.won;
      const col = colour(solution, st.g);
      tiles.forEach((t, i) => {
        if (!t) return;
        // After a loss the answer is shown; squares the player had right stay green.
        const letter = lost ? solution[i] : st.g[i];
        const c = lost ? (col[i] === 'g' ? 'g' : 'ans') : col[i];
        t.textContent = letter;
        t.className = `t ${c}` + (picked === i ? ' sel' : '');
        t.setAttribute('aria-label', `Row ${Math.floor(i / 5) + 1}, column ${i % 5 + 1}: ${letter.toUpperCase()}, ${c === 'ans' ? 'answer' : SAY[c]}`);
        t.setAttribute('aria-pressed', String(picked === i));
        t.setAttribute('aria-disabled', String(!!st.done || c === 'g'));
      });
      status.textContent = st.done ? (st.won ? `Solved in ${plural(st.n, 'swap')}` : 'Out of swaps. Here is the answer.') : `${plural(SWAPS - st.n, 'swap')} left`;
    };

    const finished = () => {
      const stars = starsFor(st);
      const rating = el('p', { className: 'stars', textContent: st.won ? starText(stars) : '' });
      if (st.won) { rating.setAttribute('role', 'img'); rating.setAttribute('aria-label', `${stars} out of 5 stars`); }
      after.replaceChildren(rating, el('div', { className: 'after' }, ...ctx.endButtons(shareText(ctx, st, solution))));
    };

    const open = i => !st.done && st.g[i] !== solution[i];

    const slide = (node, dx, dy) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      node.animate([{ transform: `translate(${dx}px,${dy}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: 180, easing: 'ease-out' });
    };

    // from: where the dragged letter was let go, so it settles from there.
    const swap = (a, b, from) => {
      picked = null;
      if (a === b || !open(a) || !open(b)) return paint();
      if (st.g[a] === st.g[b]) { paint(); return ctx.toast('Those letters are the same'); }
      const ra = from || tiles[a].getBoundingClientRect(), rb = tiles[b].getBoundingClientRect(), home = tiles[a].getBoundingClientRect();
      const g = [...st.g];
      [g[a], g[b]] = [g[b], g[a]];
      st.g = g.join('');
      st.n++;
      const won = st.g === solution;
      if (won || st.n >= SWAPS) ctx.finish(st, won); else ctx.save(st);
      paint();
      slide(tiles[b], ra.left - rb.left, ra.top - rb.top);
      slide(tiles[a], rb.left - home.left, rb.top - home.top);
      if (st.done) finished();
    };

    const tap = i => {
      if (!open(i)) return;
      if (picked === null) picked = i;
      else if (picked === i) picked = null;
      else return swap(picked, i);
      paint();
    };

    const tileAt = (x, y) => tiles.indexOf(document.elementFromPoint(x, y)?.closest('.t'));
    const endDrag = () => {
      const d = drag;
      drag = null;
      if (!d) return null;
      d.node.classList.remove('drag');
      d.node.style.transform = '';
      tiles.forEach(t => t?.classList.remove('over'));
      return d;
    };

    for (let i = 0; i < 25; i++) {
      if (HOLE(i)) { tiles.push(null); grid.append(el('span')); continue; }
      const t = el('button', { type: 'button' });
      t.addEventListener('click', () => { if (!noClick) tap(i); });
      t.addEventListener('pointerdown', e => {
        if (drag || e.button !== 0 || !open(i)) return;
        drag = { i, node: t, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        t.setPointerCapture(e.pointerId);
      });
      t.addEventListener('pointermove', e => {
        if (!drag || drag.id !== e.pointerId) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 8) return;
        drag.moved = true;
        t.classList.add('drag');
        t.style.transform = `translate(${dx}px,${dy}px)`;
        const over = tileAt(e.clientX, e.clientY);
        tiles.forEach((u, j) => u?.classList.toggle('over', j === over && j !== i && open(j)));
      });
      t.addEventListener('pointerup', e => {
        if (!drag || drag.id !== e.pointerId) return;
        const to = drag.moved ? tileAt(e.clientX, e.clientY) : -1;
        const from = t.getBoundingClientRect();
        const d = endDrag();
        if (!d.moved) return; // a tap: the click event handles it
        noClick = true;
        setTimeout(() => noClick = false, 0);
        if (to >= 0 && to !== i && open(to)) swap(i, to, from);
        else { const home = t.getBoundingClientRect(); slide(t, from.left - home.left, from.top - home.top); }
      });
      t.addEventListener('pointercancel', endDrag);
      tiles.push(t);
      grid.append(t);
    }

    ctx.view.replaceChildren(el('div', { className: 'g-lattice' },
      ...(ctx.isToday ? [] : [el('p', { className: 'sub', textContent: ctx.label })]),
      status,
      el('div', { className: 'board' }, grid),
      after));
    paint();
    if (st.done) finished();
  }
};

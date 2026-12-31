// Mini Sudoku: 6x6, digits 1-6, boxes two rows by three columns.
const CELLS = [...Array(36).keys()], DIGITS = [1, 2, 3, 4, 5, 6];
const row = i => Math.floor(i / 6), col = i => i % 6, box = i => Math.floor(row(i) / 2) * 2 + Math.floor(col(i) / 3);
const related = (i, j) => row(i) === row(j) || col(i) === col(j) || box(i) === box(j);
const mmss = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

async function play(ctx) {
  const { el, btn } = ctx;
  const data = await ctx.json('sudoku');
  if (!ctx.alive()) return;
  const { p, s } = JSON.parse(atob(data[ctx.index % data.length]));
  const given = i => p[i] !== '0';

  // v: the grid, n: pencil marks as bit masks, bad: cells marked by Check, h: undo history.
  const state = ctx.saved || { v: p, n: Array(36).fill(0), bad: [], h: [], t: 0, checked: false };
  const v = [...state.v].map(Number), n = [...state.n], bad = new Set(state.bad), h = state.h;
  let cur = CELLS.find(i => !given(i)), noting = !!state.noting;

  const root = el('div', { className: 'g-sudoku' });
  ctx.view.replaceChildren(root);

  const persist = () => {
    state.v = v.join(''); state.n = [...n]; state.bad = [...bad]; state.noting = noting;
    ctx.save(state);
  };

  function start() {
    const time = el('span', { className: 'time' });
    const cells = CELLS.map(i => {
      const b = el('button', { className: 'g-sudoku-cell' + (col(i) === 2 ? ' g-sudoku-er' : '') + (col(i) === 5 ? ' g-sudoku-lc' : '') + (row(i) % 2 && row(i) < 5 ? ' g-sudoku-eb' : '') + (row(i) === 5 ? ' g-sudoku-lr' : '') });
      b.onclick = () => { cur = i; paint(); };
      b.onfocus = () => { if (cur !== i) { cur = i; paint(); } };
      return b;
    });
    const grid = el('div', { className: 'g-sudoku-grid' }, ...cells);
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', 'Sudoku grid');

    // Taps on the tools leave focus where it was, so the keyboard keeps working on the grid.
    const tool = (label, f, cls = 'btn') => btn(label, e => { f(); if (e.detail) e.currentTarget?.blur(); }, cls);
    const undoB = tool('Undo', undo), notesB = tool('Notes', toggleNotes);
    const tools = el('div', { className: 'g-sudoku-tools' }, undoB, tool('Erase', erase), notesB, tool('Check', check));
    const pad = el('div', { className: 'g-sudoku-pad' }, ...DIGITS.map(d => tool(String(d), () => enter(d))));
    const after = el('div', { className: 'after' });

    root.replaceChildren(
      el('div', { className: 'mbar' }, el('span', { textContent: ctx.label }), time),
      el('div', { className: 'g-sudoku-wrap' }, grid),
      tools, pad, after);

    function paint() {
      const live = !state.done, here = v[cur];
      cells.forEach((b, i) => {
        const d = v[i], clash = d !== 0 && CELLS.some(j => j !== i && v[j] === d && related(i, j));
        const cl = b.classList;
        cl.toggle('g-sudoku-given', given(i));
        cl.toggle('g-sudoku-peer', live && related(i, cur));
        cl.toggle('g-sudoku-same', live && here !== 0 && d === here);
        cl.toggle('g-sudoku-cur', live && i === cur);
        cl.toggle('g-sudoku-clash', clash);
        cl.toggle('g-sudoku-bad', bad.has(i));
        const marks = DIGITS.filter(x => n[i] & (1 << x));
        if (d) b.replaceChildren(String(d));
        else if (marks.length) b.replaceChildren(el('span', { className: 'g-sudoku-notes' }, ...DIGITS.map(x => el('i', { textContent: n[i] & (1 << x) ? x : '' }))));
        else b.replaceChildren();
        const what = d ? `${d}${given(i) ? ', given' : ''}` : marks.length ? `notes ${marks.join(' ')}` : 'blank';
        b.setAttribute('aria-label', `Row ${row(i) + 1}, column ${col(i) + 1}, ${what}${clash ? ', conflict' : ''}${bad.has(i) ? ', wrong' : ''}`);
        b.setAttribute('aria-pressed', String(live && i === cur));
      });
      undoB.disabled = !h.length;
      notesB.textContent = noting ? 'Notes: on' : 'Notes: off';
      notesB.setAttribute('aria-pressed', String(noting));
      notesB.classList.toggle('main', noting);
    }

    function showEnd() {
      tools.style.display = pad.style.display = 'none';
      const note = `Solved in ${ctx.clock(state.t)}${state.checked ? ' with checks' : ''}`;
      after.replaceChildren(el('p', { className: 'g-sudoku-result', textContent: note }), ...ctx.endButtons(`Mini Sudoku ${ctx.date}\n${note}`));
      paint();
    }

    // Each history step lists [cell, value, notes, marked] as they were before the move.
    function change(edits) {
      const step = [];
      for (const [i, value, notes] of edits) {
        if (v[i] === value && n[i] === notes) continue;
        step.push([i, v[i], n[i], bad.has(i) ? 1 : 0]);
        if (v[i] !== value) bad.delete(i);
        v[i] = value; n[i] = notes;
      }
      if (!step.length) return false;
      h.push(step);
      if (h.length > 300) h.shift();
      return true;
    }

    function settle(filled) {
      paint();
      if (filled && v.every(Boolean)) {
        if (v.join('') === s) {
          persist();
          state.h = [];
          ctx.finish(state, true);
          showEnd();
          return ctx.toast(`Solved in ${ctx.clock(state.t)}`, 2600);
        }
        ctx.toast('Almost! Something isn’t right');
      }
      persist();
    }

    function enter(d) {
      if (state.done || given(cur)) return;
      if (noting) {
        if (!v[cur] && change([[cur, 0, n[cur] ^ (1 << d)]])) settle(false);
        return;
      }
      if (v[cur] === d) return erase();
      const edits = [[cur, d, 0]];
      // Placing a digit tidies that pencil mark out of its row, column and box.
      for (const i of CELLS) if (i !== cur && related(i, cur) && n[i] & (1 << d)) edits.push([i, v[i], n[i] & ~(1 << d)]);
      if (change(edits)) settle(true);
    }

    function erase() {
      if (!state.done && !given(cur) && change([[cur, 0, 0]])) settle(false);
    }

    function undo() {
      if (state.done || !h.length) return;
      const step = h.pop();
      for (const [i, value, notes, marked] of step) { v[i] = value; n[i] = notes; if (marked) bad.add(i); else bad.delete(i); }
      cur = step[0][0];
      settle(false);
    }

    function toggleNotes() {
      if (state.done) return;
      noting = !noting;
      paint(); persist();
    }

    function check() {
      if (state.done) return;
      const entries = CELLS.filter(i => !given(i) && v[i]);
      if (!entries.length) return ctx.toast('Nothing to check yet');
      state.checked = true;
      bad.clear();
      for (const i of entries) if (v[i] !== Number(s[i])) bad.add(i);
      paint(); persist();
      ctx.toast(bad.size ? `${bad.size} wrong` : 'Looking good');
    }

    ctx.onKey(k => {
      if (state.done) return false;
      if (/^[1-6]$/.test(k)) return enter(Number(k));
      if (k === 'Backspace' || k === '0') return erase();
      if (k === 'n') return toggleNotes();
      const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[k];
      if (!move) return false;
      const onGrid = grid.contains(document.activeElement);
      cur = ((row(cur) + move[0] + 6) % 6) * 6 + ((col(cur) + move[1] + 6) % 6);
      paint();
      if (onGrid) cells[cur].focus();
    });

    if (state.done) { time.textContent = ctx.clock(state.t); return showEnd(); }
    paint();
    ctx.timer(state, time);
    // The timer only saves every few seconds, so also save when the page is put away.
    const stash = () => { if (!state.done) persist(); };
    const hidden = () => { if (document.hidden) stash(); };
    addEventListener('pagehide', stash);
    document.addEventListener('visibilitychange', hidden);
    ctx.onCleanup(() => { removeEventListener('pagehide', stash); document.removeEventListener('visibilitychange', hidden); });
    persist();
  }

  if (state.done) return start();
  root.replaceChildren(el('div', { className: 'veil' },
    el('h2', { textContent: ctx.isToday ? 'Today’s mini sudoku' : ctx.label }),
    el('p', { textContent: 'Fill each row, column and 2×3 box with 1 to 6.' }),
    el('p', { textContent: ctx.saved ? `Paused at ${ctx.clock(state.t)}` : 'The timer starts when you do.' }),
    btn(ctx.saved ? 'Resume' : 'Start', start, 'btn main')));
}

export default {
  id: 'sudoku',
  name: 'Mini Sudoku',
  tagline: 'Six digits, no repeats',
  art: '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="6" fill="#7a5cc0"/><path d="M8 8h48v48H8z" fill="#fff"/><path d="M32 8v48M8 24h48M8 40h48" stroke="#7a5cc0" stroke-width="3"/><g fill="#7a5cc0"><circle cx="20" cy="16" r="4"/><circle cx="44" cy="32" r="4"/><circle cx="20" cy="48" r="4"/></g></svg>',
  summary: (st, clock) => `Solved in ${clock(st.t)}`,
  best: list => mmss(Math.min(...list.map(st => st.t))),
  bestLabel: 'Best time',
  play,
};

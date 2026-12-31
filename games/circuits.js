const HINTS = 3, MAX = 12;
const decode = s => JSON.parse(atob(s));
const bolts = n => `${n} ${n === 1 ? 'bolt' : 'bolts'}`;
const misses = n => `${n} ${n === 1 ? 'mistake' : 'mistakes'}`;

export default {
  id: 'circuits',
  name: 'Word Links',
  tagline: 'Words that link up',
  art: '<svg viewBox="0 0 64 64"><g fill="#cfe6fb" stroke="#4a86b8" stroke-width="3"><rect x="4" y="8" width="22" height="16" rx="3"/><rect x="38" y="8" width="22" height="16" rx="3"/><rect x="38" y="40" width="22" height="16" rx="3"/></g><rect x="4" y="40" width="22" height="16" rx="3" fill="#ffd84d" stroke="#b8942f" stroke-width="3"/><path d="M27 16h9m-4-4 4 4-4 4M49 26v11m-4-4 4 4 4-4M27 48h9m-4-4 4 4-4 4" fill="none" stroke="#878a92" stroke-width="3"/></svg>',
  summary: (st, clock) => st.won ? `Solved in ${clock(st.t)}` : 'Gave up',
  best: list => {
    const t = list.filter(s => s.won).map(s => s.t);
    if (!t.length) return '—';
    const b = Math.min(...t);
    return `${Math.floor(b / 60)}:${String(b % 60).padStart(2, '0')}`;
  },
  bestLabel: 'Best time',

  async play(ctx) {
    const data = await ctx.json('circuits');
    if (!ctx.alive()) return;
    const { el, btn } = ctx, P = decode(data[ctx.index % data.length]);
    const blanks = P.c.flatMap((c, i) => c?.a ? [i] : []);
    // got: boxes the player solved. buf: letters in each open box. rev: letters given by bolts.
    const st = ctx.saved || { got: [], buf: {}, rev: {}, sel: blanks[0], mistakes: 0, used: 0, t: 0 };
    const solved = i => st.got.includes(i);
    const open = () => blanks.filter(i => !solved(i));
    const links = i => P.e.filter(e => e.includes(i)).map(e => e[0] === i ? e[1] : e[0]);
    const word = i => P.c[i].t || P.c[i].a;

    const time = el('span', { className: 'time' }), count = el('span'), boxes = {};
    const grid = el('div', { className: 'grid-l' });
    grid.style.setProperty('--w', P.w);
    grid.style.setProperty('--h', P.h);
    grid.style.gridTemplateColumns = Array(P.w).fill('var(--bw)').join(' var(--gap) ');
    grid.style.gridTemplateRows = Array(P.h).fill('var(--bh)').join(' var(--gap) ');
    const place = (node, col, row) => { node.style.gridColumn = col; node.style.gridRow = row; grid.append(node); };
    P.c.forEach((c, i) => {
      if (!c) return;
      const node = c.a ? el('button', { className: 'bx blank', onclick: () => { node.blur(); select(i); } }) : el('div', { className: 'bx clue' });
      boxes[i] = node;
      place(node, (i % P.w) * 2 + 1, Math.floor(i / P.w) * 2 + 1);
    });
    for (const [a, b] of P.e) {
      const across = b - a === 1;
      const arrow = el('span', { className: 'arrow ' + (across ? 'right' : 'down') });
      arrow.setAttribute('aria-hidden', 'true');
      place(arrow, (a % P.w) * 2 + (across ? 2 : 1), Math.floor(a / P.w) * 2 + (across ? 1 : 2));
    }

    const bolt = btn('', () => { bolt.blur(); hint(); }), quit = btn('Give up', () => { quit.blur(); confirmQuit(); });
    const tools = el('div', { className: 'tools' }, bolt, quit);
    const result = el('p', { className: 'sub' }), after = el('div', { className: 'after' });
    const kb = el('div', { className: 'kb' });
    ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((letters, row) => {
      const line = el('div', { className: 'kr' + (row === 1 ? ' mid' : '') });
      const add = (label, key, cls, name) => {
        const b = el('button', { className: cls, textContent: label, onclick: () => { b.blur(); press(key); } });
        if (name) b.setAttribute('aria-label', name);
        line.append(b);
      };
      if (row === 2) add('enter', 'Enter', 'k w');
      for (const ch of letters) add(ch, ch, 'k');
      if (row === 2) add('⌫', 'Backspace', 'k w', 'Delete');
      kb.append(line);
    });

    const root = el('div', { className: 'g-circuits' },
      el('div', { className: 'mbar' }, el('span', { className: 'sub', textContent: ctx.label }), count, time),
      el('div', { className: 'area' }, grid), result, tools, after, kb);
    ctx.view.replaceChildren(root);

    // Where a box sits, spoken: the words its arrows come from and point to.
    const describe = i => {
      const name = j => P.c[j].t || (solved(j) || st.done ? P.c[j].a : 'blank');
      const from = P.e.filter(e => e[1] === i).map(e => name(e[0])), to = P.e.filter(e => e[0] === i).map(e => name(e[1]));
      return [from.length && `after ${from.join(' and ')}`, to.length && `before ${to.join(' and ')}`].filter(Boolean).join(', ');
    };

    function paint() {
      P.c.forEach((c, i) => {
        if (!c) return;
        const node = boxes[i];
        let text = word(i), cls = 'bx clue';
        if (c.a) {
          const got = solved(i), shown = got || st.done, sel = !st.done && st.sel === i, given = st.rev[i] || 0;
          text = shown ? c.a : st.buf[i] || '';
          cls = 'bx blank' + (got ? ' got' : st.done ? ' missed' : '') + (sel ? ' sel' : '') + (!text ? ' empty' : '');
          node.disabled = shown;
          node.setAttribute('aria-pressed', sel);
          node.setAttribute('aria-label', `${got ? 'Solved' : st.done ? 'Revealed' : 'Blank'} box${text ? ': ' + text : ''}${!shown && given ? `, first ${given} given` : ''}, ${describe(i)}`);
          if (!shown && given) node.replaceChildren(el('u', { textContent: text.slice(0, given) }), text.slice(given));
          else node.textContent = text || '?';
          if (got) node.append(el('i', { textContent: '✓' }));
        } else node.textContent = text;
        node.className = cls;
        node.style.setProperty('--n', Math.max(6, text.length));
      });
      count.className = 'sub';
      count.textContent = misses(st.mistakes);
      bolt.textContent = `⚡ Bolt (${HINTS - st.used})`;
      bolt.setAttribute('aria-label', `Bolt: reveal a letter, ${HINTS - st.used} left`);
      bolt.disabled = st.used >= HINTS;
      tools.hidden = kb.hidden = !!st.done;
      after.hidden = result.hidden = !st.done;
      if (st.done) {
        result.textContent = `${st.won ? 'Solved' : 'Gave up'} · ${ctx.clock(st.t)} · ${misses(st.mistakes)} · ${bolts(st.used)}`;
        after.replaceChildren(...ctx.endButtons(`Word Links, ${ctx.date}\n${st.won ? '⚡ Solved' : 'Gave up'} in ${ctx.clock(st.t)}\n${misses(st.mistakes)}, ${bolts(st.used)} used`));
      }
    }

    function select(i) {
      if (st.done || solved(i)) return;
      st.sel = i;
      paint();
      ctx.save(st);
    }

    function step(dir) {
      const left = open(), at = left.indexOf(st.sel);
      select(left[(at + dir + left.length) % left.length]);
    }

    function solve(i) {
      st.got.push(i);
      delete st.buf[i];
      const left = open();
      if (!left.length) return end(true);
      // Move on to a neighbouring blank, the one this answer just helped.
      st.sel = links(i).find(j => left.includes(j)) ?? left[0];
      paint();
      ctx.save(st);
    }

    function end(won) {
      st.done = true;
      ctx.finish(st, won);
      paint();
      ctx.toast(won ? 'All linked!' : 'Answers shown');
    }

    function shake(i) {
      const node = boxes[i];
      node.classList.remove('shake');
      void node.offsetWidth;
      node.classList.add('shake');
    }

    function submit() {
      const i = st.sel, guess = st.buf[i] || '';
      if (!guess) return ctx.toast('Type a word first');
      if (guess === P.c[i].a) return solve(i);
      // These suit the clue boxes, but a neighbouring blank could then never be filled.
      if (P.alt?.[i]?.includes(guess) && links(i).some(j => P.c[j].a && !solved(j))) {
        ctx.toast('Fits the clues, but not the next blank', 2600);
        return shake(i);
      }
      st.mistakes++;
      st.buf[i] = P.c[i].a.slice(0, st.rev[i] || 0);
      ctx.toast('Not quite');
      paint();
      shake(i);
      ctx.save(st);
    }

    function hint() {
      const i = st.sel;
      if (st.done || solved(i) || st.used >= HINTS) return;
      st.used++;
      st.rev[i] = (st.rev[i] || 0) + 1;
      st.buf[i] = P.c[i].a.slice(0, st.rev[i]);
      if (st.rev[i] >= P.c[i].a.length) return solve(i);
      paint();
      ctx.save(st);
    }

    function confirmQuit() {
      if (st.done) return;
      ctx.modal(
        el('h2', { textContent: 'Give up?' }),
        el('p', { textContent: 'This shows every answer and counts as a loss.' }),
        el('div', { className: 'dbtns' },
          btn('Keep playing', () => ctx.closeModal()),
          btn('Show answers', () => { ctx.closeModal(); if (ctx.alive() && !st.done) end(false); }, 'btn main')));
    }

    function press(k) {
      if (st.done) return false;
      const i = st.sel, cur = st.buf[i] || '';
      if (/^[a-z]$/.test(k)) {
        if (cur.length >= MAX) return;
        st.buf[i] = cur + k;
      } else if (k === 'Backspace') {
        if (cur.length <= (st.rev[i] || 0)) return;
        st.buf[i] = cur.slice(0, -1);
      } else if (k === 'Enter') return submit();
      else if (k === 'Tab') return false;
      else if (k === 'ArrowRight' || k === 'ArrowDown') return step(1);
      else if (k === 'ArrowLeft' || k === 'ArrowUp') return step(-1);
      else return false;
      paint();
      ctx.save(st);
    }

    paint();
    ctx.onKey(press);
    ctx.timer(st, time);
  },
};

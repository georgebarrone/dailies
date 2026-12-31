// Daily Movie: name the film in six tries. Each miss or skip reveals a sharper clue.
const TRIES = 6, MAX_HITS = 8;

const decode = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0))));
// Ignores case, accents and punctuation.
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const noArticle = s => s.replace(/^(the|an|a) (?=.)/, '');
const squash = s => s.replace(/ /g, '');

function indexTitles(titles) {
  return titles.map(label => {
    const name = plain(label.replace(/ \(\d{4}\)$/, '')), year = label.slice(-5, -1);
    return { label, name, year, keys: [...new Set([squash(name), squash(noArticle(name))])] };
  });
}
function search(list, text) {
  let q = plain(text), year = '';
  const m = q.match(/^(.+) ((?:19|20)\d\d)$/);
  if (m) [, q, year] = m;
  if (!q) return [];
  const qs = [...new Set([squash(q), squash(noArticle(q))])], words = noArticle(q).split(' ');
  const hits = [];
  for (const f of list) {
    if (year && f.year !== year) continue;
    let rank = 9;
    // A match that needed the query's article dropped ranks just behind one that didn't.
    for (const k of f.keys) qs.forEach((s, i) => { rank = Math.min(rank, i * .5 + (k === s ? 0 : k.startsWith(s) ? 1 : k.includes(s) ? 3 : 9)); });
    if (rank > 2 && words.every(w => (' ' + f.name).includes(' ' + w))) rank = 2;
    if (rank < 9) hits.push([rank, f]);
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length || a[1].label.localeCompare(b[1].label)).slice(0, MAX_HITS).map(h => h[1].label);
}

const isAnswer = (label, film) => label.slice(-5, -1) === String(film.y) && [film.t, ...film.alt].some(t => plain(t) === plain(label.slice(0, -7)));

export default {
  id: 'movie',
  name: 'Daily Movie',
  tagline: 'Name the film in six clues',
  art: '<svg viewBox="0 0 64 64"><rect x="4" y="22" width="56" height="38" rx="6" fill="#3a3f4b"/><path d="M4 12l54-9 2 12-54 9z" fill="#c94f4f"/><path d="M15 10l9 11M31 8l9 11M47 5l9 11" stroke="#fff" stroke-width="5"/><path d="M26 31l17 10-17 10z" fill="#fff"/></svg>',
  summary: st => st.won ? `Got it in ${st.g.length}` : 'Missed this one',
  best: list => { const w = list.filter(s => s.won).map(s => s.g.length); return w.length ? String(Math.min(...w)) : '–'; },
  bestLabel: 'Best',

  async play(ctx) {
    const data = await ctx.json('movie');
    if (!ctx.alive()) return;
    const { el, btn } = ctx, n = data.days.length;
    const film = decode(data.days[((ctx.index % n) + n) % n]);
    const list = indexTitles(data.titles);
    // g holds one entry per turn used: a "Title (Year)" guess, or '' for a skip.
    const st = ctx.saved || { g: [] };
    const touch = matchMedia('(pointer: coarse)').matches;
    let picked = '', hits = [], active = -1;

    const outcome = i => i >= st.g.length ? '' : !st.g[i] ? 'skip' : st.won && i === st.g.length - 1 ? 'right' : 'wrong';
    const slots = el('ol', { className: 'slots' });
    const clues = el('div', { className: 'clues-list' });
    const live = el('div', { className: 'live' }); live.setAttribute('aria-live', 'polite');

    const input = el('input', { type: 'text', className: 'field', placeholder: 'Type a film title', autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
    for (const [k, v] of [['autocorrect', 'off'], ['autocapitalize', 'off'], ['role', 'combobox'], ['aria-label', 'Film title'], ['aria-autocomplete', 'list'], ['aria-controls', 'g-movie-list'], ['aria-expanded', 'false']]) input.setAttribute(k, v);
    const menu = el('ul', { className: 'menu', id: 'g-movie-list', hidden: true }); menu.setAttribute('role', 'listbox');

    const close = () => { menu.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    // Keep the list inside whatever the on-screen keyboard leaves visible.
    const fit = () => {
      if (menu.hidden) return;
      const vv = window.visualViewport, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
      menu.style.maxHeight = Math.max(92, Math.min(360, bottom - input.getBoundingClientRect().bottom - 8)) + 'px';
    };
    const mark = i => {
      active = i;
      [...menu.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
      const li = menu.children[i];
      if (li?.id) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); }
    };
    const pick = label => { picked = label; input.value = label; go.disabled = false; close(); };
    const suggest = () => {
      picked = ''; go.disabled = true;
      if (!plain(input.value)) return close();
      hits = search(list, input.value);
      menu.replaceChildren(...(hits.length ? hits.map((label, i) => {
        const used = st.g.includes(label);
        const li = el('li', { id: 'g-movie-opt' + i, className: used ? 'used' : '', textContent: used ? `${label} – already guessed` : label, onmousedown: e => e.preventDefault(), onclick: () => used ? ctx.toast('You already guessed that one') : pick(label) });
        li.setAttribute('role', 'option');
        return li;
      }) : [el('li', { className: 'none', textContent: 'No matching film' })]));
      menu.hidden = false; input.setAttribute('aria-expanded', 'true'); menu.scrollTop = 0;
      mark(hits.length ? 0 : -1); fit();
    };

    const turn = guess => {
      if (st.done) return;
      if (guess && st.g.includes(guess)) return ctx.toast('You already guessed that one');
      st.g.push(guess);
      const won = !!guess && isAnswer(guess, film);
      input.value = picked = ''; go.disabled = true; close();
      if (touch) input.blur();
      if (won || st.g.length >= TRIES) {
        st.done = true; st.won = won;
        ctx.finish(st, won);
        draw();
        live.textContent = `${won ? 'Correct' : 'Out of guesses'}. The film was ${film.t}, ${film.y}.`;
        ctx.toast(won ? `Got it in ${st.g.length}!` : film.t, won ? 2000 : 4000);
      } else {
        ctx.save(st);
        draw();
        live.textContent = `${guess ? 'Not that one' : 'Skipped'}. Clue ${st.g.length + 1}: ${film.c[st.g.length]}`;
        if (guess) ctx.toast('Not that one');
      }
    };
    const submit = () => picked ? turn(picked) : ctx.toast('Pick a film from the list');

    input.oninput = suggest;
    input.onfocus = () => { if (input.value && !picked) suggest(); };
    input.onblur = close;
    input.onkeydown = e => {
      if (e.isComposing) return;
      const open = !menu.hidden && hits.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (open) mark((active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
        else if (input.value) suggest();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!open) return submit();
        if (st.g.includes(hits[active])) return ctx.toast('You already guessed that one');
        pick(hits[active]);
      } else if (e.key === 'Escape') { e.preventDefault(); if (menu.hidden) input.value = picked = '', go.disabled = true; else close(); }
    };

    const skip = btn('Skip', () => turn(''));
    const go = btn('Guess', submit, 'btn main'); go.disabled = true;
    const form = el('div', { className: 'form' }, el('div', { className: 'combo' }, input, menu), el('div', { className: 'go' }, skip, go));
    const after = el('div', { className: 'after' });

    const clue = (i, latest) => {
      const prev = i && !st.done ? st.g[i - 1] : null;
      return el('div', { className: 'clue' + (latest ? ' new' : '') },
        el('b', { textContent: `Clue ${i + 1} of ${TRIES}` }),
        el('p', { textContent: film.c[i] }),
        ...(prev === null ? [] : [el('small', { textContent: prev ? `✕ Not ${prev}` : '» You skipped' })]));
    };

    function draw() {
      slots.replaceChildren(...Array.from({ length: TRIES }, (_, i) => {
        const o = outcome(i), [icon, word] = { right: ['✓', 'Correct'], wrong: ['✕', 'Wrong'], skip: ['»', 'Skip'], '': [String(i + 1), ''] }[o];
        const li = el('li', { className: o || (i === st.g.length && !st.done ? 'now' : '') }, el('b', { textContent: icon }), el('span', { textContent: word }));
        li.setAttribute('aria-label', `Guess ${i + 1}: ${o ? word + (st.g[i] ? ', ' + st.g[i] : '') : 'not used'}`);
        return li;
      }));
      if (!st.done) {
        clues.replaceChildren(...Array.from({ length: st.g.length + 1 }, (_, k) => clue(st.g.length - k, k === 0)));
      } else {
        const tried = st.g.map((g, i) => el('li', { textContent: `${{ right: '✓', wrong: '✕', skip: '»' }[outcome(i)]} ${g || 'Skipped'}` }));
        clues.replaceChildren(
          el('div', { className: 'reveal' },
            el('p', { textContent: st.won ? `Got it in ${st.g.length}` : 'The film was' }),
            el('h2', { textContent: `${film.t} (${film.y})` })),
          ...film.c.map((_, i) => clue(i)),
          el('div', { className: 'clue' }, el('b', { textContent: 'Your guesses' }), el('ul', { className: 'tried' }, ...tried)));
        form.hidden = true;
        after.replaceChildren(...ctx.endButtons(share()));
      }
      clues.scrollTop = 0;
    }
    const share = () => `Daily Movie ${ctx.date} ${st.won ? st.g.length : 'X'}/${TRIES}\n` +
      Array.from({ length: TRIES }, (_, i) => ({ right: '🟩', wrong: '🟥', skip: '⬛', '': '⬜' })[outcome(i)]).join('');

    ctx.view.replaceChildren(el('div', { className: 'g-movie' },
      ...(ctx.isToday ? [] : [el('p', { className: 'sub', textContent: ctx.label })]),
      slots, form, clues, after, live));
    draw();

    const vv = window.visualViewport;
    vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
    ctx.onCleanup(() => { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); });
  }
};

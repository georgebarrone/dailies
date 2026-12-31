# Adding a game

A game is `games/<id>.js` (default export below), `games/<id>.css`, `data/<id>.json`, and the
generator `scripts/make-<id>.mjs`. Plain ES modules, no build step, no dependencies, no network
calls except `ctx.json`. Every CSS selector starts with `.g-<id>`.

    export default {
      id, name, tagline,          // tagline: shown on the home card, under 35 characters
      art,                        // '<svg viewBox="0 0 64 64">…</svg>', flat and simple
      summary: (st, clock) => '', // home card text once finished, e.g. "Solved in 1:32"
      best: list => '',           // short string for stats, from finished saved states (never empty list)
      bestLabel: 'Best time',
      async play(ctx) {}          // draw the game into ctx.view with replaceChildren
    }

ctx:
- `view, el(tag, props, ...children), btn(label, onclick, cls)`; cls `'btn'` or `'btn main'`
- `date`, `index` (day number from 0; use `data[index % data.length]`), `isToday`, `label`
- `json('<id>')` loads `data/<id>.json`. Call `ctx.alive()` after every await or timeout, and stop if false.
- `saved`: earlier state for this date, or null. Restore it exactly, finished games included.
- `save(state)` after every move. State is plain JSON; `done, won, onDay, t` are reserved.
- `finish(state, won)` once, at the end. `endButtons(shareText)` returns the buttons for a finished game.
- `timer(state, node)` counts `state.t` seconds into node, pausing when hidden. `clock(seconds)` gives "1:05".
- `onKey((key, shift) => …)`: a-z, 0-9, Enter, Backspace, Arrow*, Tab, ' '. Return false if unused.
- `onCleanup(fn)`: remove any window listeners, intervals and animation frames here.
- `toast(text, ms)`, `modal(...nodes)`, `closeModal()`, `share(text)`

Shared CSS: variables `--bg --fg --mut --line --strong --card --key --g --y --n --sel --word --bad`
(light and dark handled), and classes `.after` (end-button row), `.sub` (small grey text), `.veil`
(centred start screen), `.mbar` (top bar), `.time`. Don't define new class names outside `.g-<id>`.

Must work at 375x667 with no page scrolling during play, by touch, mouse and keyboard. Buttons are
at least 40px, have accessible names, and state is never shown by colour alone where avoidable.
Puzzle data is base64 of JSON per entry, so answers aren't readable at a glance.

# Keeping puzzles coming

`scripts/extend.mjs` runs with the daily update. When a game has under 60 days left it adds a batch
to the end of `data/<id>.json`. Past entries must never move: saved games are matched by position.
So don't rerun a `make-*.mjs` script by hand once the site is live, since that rebuilds from day one.
Daily Movie has 120 hand-written films first; later ones come from Wikidata (CC0) facts.

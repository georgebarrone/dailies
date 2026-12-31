// Network first, so new puzzles and fixes show up right away; the saved copy is for playing offline.
const C = 'dailies-v2', FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'data/wordle.json', 'data/words.json', 'data/minis.json', 'data/practice.json',
  ...['sudoku', 'lattice', 'circuits', 'rush', 'movie'].flatMap(g => [`games/${g}.js`, `games/${g}.css`, `data/${g}.json`])];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});

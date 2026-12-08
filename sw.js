/* Steady service worker: offline cache. Bump CACHE whenever a file changes. */
const CACHE = 'steady-v5b';
const ASSETS = ['./', './index.html', './aaron.html', './style.css', './plan.js', './shared.js', './app.js', './aaron.js', './manifest.webmanifest', './aaron.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return; // sync calls go straight to the network
  // Network first so updates arrive, cache copy when offline.
  e.respondWith(fetch(r).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); } return res; })
    .catch(() => caches.match(r, { ignoreSearch: true }).then(hit => hit || (r.mode === 'navigate' ? caches.match(u.pathname.endsWith('aaron.html') ? './aaron.html' : './index.html') : undefined))));
});

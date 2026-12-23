// Family Hub service worker: makes the app installable and lets it open offline.
// Network first, so new uploads show up right away; falls back to the cached copy offline.
const CACHE = 'family-hub-v10';
const SHELL = ['./', './index.html', './app.css', './app.js', './icons.js', './color-chart.js', './event-editor.js', './firebase-config.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const cacheable = url.origin === location.origin
    || url.hostname === 'www.gstatic.com'
    || url.hostname === 'fonts.googleapis.com'
    || url.hostname === 'fonts.gstatic.com';
  // Never touch Firebase API traffic or Google sign-in.
  if (!cacheable) return;
  e.respondWith(
    // Same-origin files skip the browser's HTTP cache so a new upload shows up on the next open.
    (url.origin !== location.origin ? fetch(req) : req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache' }) : fetch(new Request(req, { cache: 'no-cache' }))).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});

/* Aniclipse clean build service worker.
   Network-first app shell so a new deploy shows immediately;
   cache is only an offline fallback. Only same-origin GET
   requests are handled; Firebase calls pass through untouched. */
const SHELL_CACHE = 'aniclipse-clean-shell-v7';
const SHELL_FILES = ['./', './index.html', './styles.css', './script.js', './manifest.json', './favicon.png'];
const SHELL_PATHS = ['/', '/index.html', '/styles.css', '/script.js', '/manifest.json', '/favicon.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => Promise.allSettled(SHELL_FILES.map(f => cache.add(f))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== SHELL_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; /* Firebase etc: untouched */
  const isShell = req.mode === 'navigate' || SHELL_PATHS.some(p => url.pathname.endsWith(p));
  if (!isShell) return;
  event.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then(cached => cached || caches.match('./index.html')))
  );
});

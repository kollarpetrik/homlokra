// Hálózat elsőként, hogy a frissítés azonnal megérkezzen; net nélkül a mentett példány indul.
const CACHE = 'homlokra-v1';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'logic.js', 'decks.js', 'sound.js', 'recorder.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('homlokra-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = () => cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => {
      if (r.ok && r.status === 200) cache.put(e.request, r.clone());
      return r;
    });
    const slow = new Promise((r) => { setTimeout(r, 2500); });
    try {
      return (await Promise.race([net, slow.then(saved)])) || (await net);
    } catch {
      return (await saved()) || Response.error();
    }
  })());
});

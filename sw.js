// Tutta l'app sta in memoria: dopo la prima apertura funziona senza rete.
const VERSIONE = 'taccuino-1.1.0';
const FILE = ['./', 'index.html', 'style.css', 'app.js', 'db.js', 'testo.js', 'zip.js', 'fogli.js', 'media.js', 'copia.js', 'manifest.webmanifest', 'icone/icona-192.png', 'icone/icona-512.png', 'icone/icona-maschera-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSIONE).then((c) => c.addAll(FILE.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('taccuino-') && k !== VERSIONE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'aggiorna') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSIONE);
    const r = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return r || fetch(e.request);
  })());
});

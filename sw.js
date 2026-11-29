// Service worker: permite abrir la app sin conexión.
const CACHE = 'caja-v5';
const FB_CACHE = 'caja-firebase-sdk'; // versión fija en la URL: no cambia nunca
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'parser.js', 'store.js', 'manifest.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== FB_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const isShell = url.origin === location.origin;
  const isFbSdk = url.hostname === 'www.gstatic.com';
  if (!isShell && !isFbSdk) return; // Firestore va directo a la red
  // SDK de Firebase: caché primero (es grande y nunca cambia) → la app abre mucho más rápido
  if (isFbSdk) {
    e.respondWith(caches.open(FB_CACHE).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  // Red primero (para recibir actualizaciones), caché si no hay conexión
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

// Service worker de «Monitor de Bosque»: abre la app sin señal (la última versión publicada cuando hay red).
// Los datos NUNCA se guardan aquí: la app los guarda en IndexedDB (cola) y los envía a Supabase cuando hay señal.
// version.json NO se intercepta: la app lo pide a la red para saber si hay versión nueva.
const VERSION = 'bosques-v1.4.3';   // = APP_VERSION de app.html = version.json (subir los 3 juntos)
const CDN = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.min.js'];
const PROPIOS = /\/(app\.html|manifest\.json|icon-192\.png|icon-512\.png|icon-maskable-512\.png|apple-touch-icon\.png)$/;

self.addEventListener('install', e => {
  // app.html y la librería son OBLIGATORIAS: si una no baja (señal débil) la instalación falla, sigue la versión anterior completa y se reintenta
  const bajar = (c, u) => c.add(new Request(u, { cache: 'reload' }));
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(CDN.concat('app.html').map(u => bajar(c, u)))
    .then(() => Promise.all(['manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'].map(u => bajar(c, u).catch(() => null)))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('bosques-v') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Red primero, pero con señal débil no espera más de 5 s: usa la copia guardada
const redConTiempo = req => new Promise((ok, mal) => { const t = setTimeout(() => mal(new Error('lento')), 5000); fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }).then(r => { clearTimeout(t); ok(r); }, e => { clearTimeout(t); mal(e); }); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (CDN.includes(req.url)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { const c = res.clone(); caches.open(VERSION).then(k => k.put(req, c)); return res; })));
    return;
  }
  if (url.origin === self.location.origin && PROPIOS.test(url.pathname)) {
    e.respondWith(redConTiempo(req)
      .then(res => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then(k => k.put(req, c)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req))));
  }
});

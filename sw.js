// sw.js (raíz) — RETIRADO (08-12-2026, auditoría 03 · L3). Lo registraba la antigua /app.html (hoy 404); nada del sitio actual lo registra.
// Este reemplazo existe solo para que los navegadores que aún lo tienen instalado lo desinstalen:
// borra SOLO sus propias cachés (nunca las de las PWA, que tienen otros nombres) y se da de baja.
// No tiene manejador «fetch»: mientras vive, todo va directo a la red. Se puede borrar después del 31-03-2027.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  await Promise.all(['copamiento-app-v1', 'copamiento-app-v1-tiles'].map(k => caches.delete(k)));
  await self.registration.unregister();
})()));

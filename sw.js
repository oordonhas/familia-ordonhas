/* =====================================================================
   Família Ordonhas — service worker
   Guarda uma cópia do app no celular: abre mesmo sem internet
   (os dados também ficam guardados e sincronizam quando a conexão volta).
   Sempre tenta a versão mais nova primeiro; sem internet, usa a cópia.
   ===================================================================== */
const CACHE = 'ordonhas-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  const doApp = u.origin === location.origin, doFirebase = u.hostname === 'www.gstatic.com' && u.pathname.includes('/firebasejs/');
  if (!doApp && !doFirebase) return;          // o resto (dados do Firebase) passa direto
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)); }
    return res;
  }).catch(async () => (await caches.match(r, {ignoreSearch: true}))
      || (r.mode === 'navigate' && ((await caches.match('./')) || (await caches.match('index.html'))))
      || Response.error()));
});

/* ---------- notificações ---------- */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Família Ordonhas', {
    body: d.body || '',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: d.tag,
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});

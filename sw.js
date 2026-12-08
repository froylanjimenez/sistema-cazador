const CACHE = 'sistema-v1';
const ASSETS = ['./', 'index.html', 'app.js', 'styles.css', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'sistema-state').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      if (res.ok && new URL(e.request.url).origin === location.origin) {
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Recordatorio en segundo plano (Chrome Android, app instalada; el navegador decide la frecuencia)
async function remind() {
  const c = await caches.open('sistema-state');
  const r = await c.match('state');
  if (!r) return;
  const s = await r.json();
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (s.doneDay === today) return;
  await self.registration.showNotification('[SISTEMA] Misión diaria pendiente', {
    body: 'La misión de hoy no se ha completado. Si no la cumples antes de medianoche, recibirás una penalización.',
    icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'daily', renotify: true,
    vibrate: [200, 100, 200]
  });
}
self.addEventListener('periodicsync', e => { if (e.tag === 'quest-reminder') e.waitUntil(remind()); });

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => {
    if (list.length) return list[0].focus();
    return self.clients.openWindow('./');
  }));
});

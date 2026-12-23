// ABU MAFHAL HUB - Self-Cleaning Service Worker v4
// Clears legacy v1/v2/v3 caches that could cause stale chunk / reload loops or intercept Supabase requests.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => {
        clients.forEach((client) => {
          try {
            client.postMessage({ type: 'SW_CLEARED' });
          } catch (_) {}
        });
      })
      .catch(() => {})
  );
});

const CACHE_NAME = 'hory-organizer-v4';
const CORE_ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './badge-96.png'];
const CACHE_FIRST_FILES = ['/manifest.json', '/icon-192.png', '/icon-512.png', '/badge-96.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Ikony a badge bereme rovnou z mezipaměti (notifikace na slabém signálu se nezdržují)
  const isStaticAsset = CACHE_FIRST_FILES.some((f) => url.pathname.endsWith(f));
  if (isStaticAsset) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// Příjem Push notifikací na pozadí (Android + iPhone PWA)
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { data: { body: event.data ? event.data.text() : '' } };
  }
  const data = payload.data || {};
  const notif = payload.notification || {};
  const isImportant = data.important === '1';
  const title = data.title || notif.title || 'Hory – Nová zpráva';
  const body = data.body || notif.body || 'Máš novou zprávu v týmovém chatu.';
  const targetUrl = data.url || './?tab=chat';
  const msgTag = data.msgId ? ('hory-chat-' + data.msgId) : ('hory-chat-' + Date.now());

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icon-192.png',
      badge: './badge-96.png',
      tag: msgTag,
      renotify: true,
      requireInteraction: isImportant,
      vibrate: isImportant ? [250, 100, 250, 100, 250] : [180, 80, 180],
      data: { url: targetUrl }
    })
  );
});

// Kliknutí na notifikaci otevře rovnou Chat
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || './?tab=chat';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'OPEN_CHAT' });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
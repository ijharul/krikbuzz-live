const STATIC_CACHE = 'krikbuzz-static-v4';
const API_CACHE = 'krikbuzz-api-v1';

const APP_SHELL = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isMatchReadRequest(request, url) {
  return (
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    (url.pathname === '/api/matches' ||
      (url.pathname.startsWith('/api/matches/') && !url.pathname.endsWith('/predictions/me')))
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept WebSocket upgrades or auth/push endpoints
  if (url.pathname.startsWith('/ws') || url.pathname.startsWith('/api/auth') || url.pathname.startsWith('/api/push')) {
    return;
  }

  // Network-first for match & scorecard API reads with cached offline/5xx fallback
  if (isMatchReadRequest(request, url)) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(API_CACHE).then((cache) => cache.put(request, clone).catch(() => {})).catch(() => {});
            return response;
          }
          if (response && (response.status === 502 || response.status === 503 || response.status === 504)) {
            const cached = await caches.match(request);
            if (cached) {
              const headers = new Headers(cached.headers);
              headers.set('X-Krikbuzz-Cache', 'offline');
              return new Response(cached.body, {
                status: cached.status,
                statusText: cached.statusText,
                headers
              });
            }
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) {
            const headers = new Headers(cached.headers);
            headers.set('X-Krikbuzz-Cache', 'offline');
            return new Response(cached.body, {
              status: cached.status,
              statusText: cached.statusText,
              headers
            });
          }
          return new Response(
            JSON.stringify({ error: 'Offline and no cached scorecard available yet.' }),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json' }
            }
          );
        })
    );
    return;
  }

  // Skip other API paths
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: network-first, fallback to cached app shell on offline or 502/503/504
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put('/index.html', clone).catch(() => {})).catch(() => {});
            return response;
          }
          if (response && (response.status === 502 || response.status === 503 || response.status === 504)) {
            const cachedShell = await caches.match('/index.html');
            if (cachedShell) return cachedShell;
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Static assets: stale-while-revalidate (same-origin only)
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const clone = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone).catch(() => {})).catch(() => {});
            }
            return response;
          })
          .catch(() => cached);

        return cached || fetchPromise;
      })
    );
  }
});

// Wicket Push Notifications (calm copy, no aggressive vibration/renotify spam)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Wicket update · Krikbuzz Live',
    body: 'A wicket fell in your followed match.',
    url: '/',
    tag: 'krikbuzz-wicket'
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      let safeUrl = '/';
      if (parsed.url) {
        try {
          const resolved = new URL(parsed.url, self.location.origin);
          if (resolved.origin === self.location.origin) {
            safeUrl = resolved.pathname + resolved.search;
          }
        } catch {
          safeUrl = '/';
        }
      } else if (parsed.matchId) {
        safeUrl = `/?match=${encodeURIComponent(parsed.matchId)}`;
      }
      payload = {
        ...payload,
        ...parsed,
        title: parsed.title || payload.title,
        body: parsed.body || parsed.message || payload.body,
        url: safeUrl
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: payload.tag || 'krikbuzz-wicket',
      renotify: false,
      requireInteraction: false,
      data: { url: payload.url }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          if ('navigate' in client && targetUrl !== '/') {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

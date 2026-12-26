const STATIC_CACHE = 'krikbuzz-static-v5';
const API_CACHE = 'krikbuzz-api-v2';

const APP_SHELL = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png'
];

const INITIAL_API_URLS = ['/api/matches', '/api/matches/demo'];

function extractAssetUrlsFromHtml(html) {
  if (typeof html !== 'string' || !html) return [];
  const origin = typeof self !== 'undefined' && self.location ? self.location.origin : '';
  const urls = new Set();
  const attrPattern = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  let match;

  while ((match = attrPattern.exec(html)) !== null) {
    const raw = match[1].trim().split('#')[0];
    if (!raw || raw.startsWith('//')) continue;

    if (raw.startsWith('/assets/')) {
      urls.add(raw);
    } else if (raw.startsWith('./assets/')) {
      urls.add(raw.slice(1));
    } else if (origin && raw.startsWith(`${origin}/assets/`)) {
      urls.add(raw.slice(origin.length));
    }
  }

  return Array.from(urls);
}

function isMatchReadPath(pathname) {
  return (
    pathname === '/api/matches' ||
    (pathname.startsWith('/api/matches/') && !pathname.endsWith('/predictions/me'))
  );
}

function isMatchReadRequest(request, url) {
  return (
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    isMatchReadPath(url.pathname)
  );
}

async function precacheOnInstall() {
  const staticCache = await caches.open(STATIC_CACHE);

  // 1. Precache app shell URLs resiliently per-URL so one failure does not break install
  await Promise.all(
    APP_SHELL.map((shellUrl) => staticCache.add(shellUrl).catch(() => {}))
  );

  // 2. Fetch fresh root HTML, store for both '/' and '/index.html', and precache discovered /assets/... bundles
  try {
    const rootResponse = await fetch('/', { cache: 'no-cache' });
    if (rootResponse && rootResponse.ok) {
      const rootClone = rootResponse.clone();
      const indexClone = rootResponse.clone();
      const html = await rootResponse.text();

      await Promise.all([
        staticCache.put('/', rootClone).catch(() => {}),
        staticCache.put('/index.html', indexClone).catch(() => {})
      ]);

      const assetUrls = extractAssetUrlsFromHtml(html);
      await Promise.all(
        assetUrls.map(async (assetUrl) => {
          try {
            const assetResponse = await fetch(assetUrl);
            if (assetResponse && assetResponse.ok) {
              await staticCache.put(assetUrl, assetResponse);
            }
          } catch {
            // Ignore individual asset precache failures
          }
        })
      );
    }
  } catch {
    // Ignore if offline during install
  }

  // 3. Warm initial match list and demo scorecard API responses into API_CACHE
  try {
    const apiCache = await caches.open(API_CACHE);
    await Promise.all(
      INITIAL_API_URLS.map(async (apiUrl) => {
        try {
          const apiResponse = await fetch(apiUrl, {
            cache: 'no-cache',
            headers: { Accept: 'application/json' }
          });
          if (apiResponse && apiResponse.ok) {
            await apiCache.put(apiUrl, apiResponse);
          }
        } catch {
          // Ignore if offline during install
        }
      })
    );
  } catch {
    // Ignore cache open failures
  }
}

async function warmCacheUrls(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;

  const apiUrls = new Set();
  const staticUrls = new Set();

  for (const rawUrl of urls) {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) continue;
    let parsed;
    try {
      parsed = new URL(rawUrl, self.location.origin);
    } catch {
      continue;
    }

    if (parsed.origin !== self.location.origin) continue;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
    if (
      parsed.pathname.startsWith('/ws') ||
      parsed.pathname.startsWith('/api/auth') ||
      parsed.pathname.startsWith('/api/push')
    ) {
      continue;
    }

    const relativeUrl = parsed.pathname + parsed.search;

    if (isMatchReadPath(parsed.pathname)) {
      apiUrls.add(relativeUrl);
    } else if (!parsed.pathname.startsWith('/api/')) {
      staticUrls.add(relativeUrl);
    }
  }

  const tasks = [];

  if (apiUrls.size > 0) {
    tasks.push(
      caches.open(API_CACHE).then((apiCache) =>
        Promise.all(
          Array.from(apiUrls).map(async (apiUrl) => {
            try {
              const res = await fetch(apiUrl, {
                cache: 'no-cache',
                headers: { Accept: 'application/json' }
              });
              if (res && res.ok) {
                await apiCache.put(apiUrl, res);
              }
            } catch {
              // Ignore offline/network errors during cache warming
            }
          })
        )
      )
    );
  }

  if (staticUrls.size > 0) {
    tasks.push(
      caches.open(STATIC_CACHE).then((staticCache) =>
        Promise.all(
          Array.from(staticUrls).map(async (staticUrl) => {
            try {
              const existing = await staticCache.match(staticUrl);
              if (existing) return;
              const res = await fetch(staticUrl);
              if (res && res.ok) {
                await staticCache.put(staticUrl, res);
              }
            } catch {
              // Ignore offline/network errors during cache warming
            }
          })
        )
      )
    );
  }

  await Promise.all(tasks);
}

async function getCachedMatchResponse(request, url) {
  const cached = (await caches.match(request)) || (await caches.match(url.pathname));
  if (!cached) return null;

  const headers = new Headers(cached.headers);
  headers.set('X-Krikbuzz-Cache', 'offline');
  return new Response(cached.body, {
    status: cached.status,
    statusText: cached.statusText,
    headers
  });
}

async function getCachedAppShell() {
  return (await caches.match('/index.html')) || (await caches.match('/'));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheOnInstall().then(() => self.skipWaiting()));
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

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'WARM_CACHE' && Array.isArray(data.urls)) {
    event.waitUntil(warmCacheUrls(data.urls));
  }
});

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
            const cached = await getCachedMatchResponse(request, url);
            if (cached) return cached;
          }
          return response;
        })
        .catch(async () => {
          const cached = await getCachedMatchResponse(request, url);
          if (cached) return cached;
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
            const cachedShell = await getCachedAppShell();
            if (cachedShell) return cachedShell;
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = await getCachedAppShell();
          return (
            cachedShell ||
            new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
          );
        })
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
          .catch(
            () =>
              cached ||
              (typeof Response.error === 'function' ? Response.error() : new Response('', { status: 503 }))
          );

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

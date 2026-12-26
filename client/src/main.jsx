import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

function collectWarmCacheUrls() {
  const urls = new Set(['/api/matches', '/api/matches/demo']);

  try {
    const matchParam = new URLSearchParams(window.location.search).get('match');
    if (matchParam && matchParam !== 'demo') {
      urls.add(`/api/matches/${encodeURIComponent(matchParam)}`);
    }
  } catch {
    // Ignore invalid query string
  }

  const elements = document.querySelectorAll(
    'script[src], link[rel="stylesheet"][href], link[rel="modulepreload"][href]'
  );
  for (const el of elements) {
    const raw = el.getAttribute('src') || el.getAttribute('href');
    if (!raw) continue;
    try {
      const resolved = new URL(raw, window.location.origin);
      if (resolved.origin === window.location.origin && resolved.pathname.startsWith('/assets/')) {
        urls.add(resolved.pathname + resolved.search);
      }
    } catch {
      // Ignore malformed URLs
    }
  }

  return Array.from(urls);
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker
    .register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then((registration) => {
      const worker = registration?.active || navigator.serviceWorker.controller;
      if (!worker) return;
      worker.postMessage({
        type: 'WARM_CACHE',
        urls: collectWarmCacheUrls()
      });
    })
    .catch((err) => {
      console.warn('[PWA] Service worker registration skipped:', err?.message);
    });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Service Worker: App-Shell offline verfügbar, Angebotsdaten immer frisch aus dem Netz
const VERSION = 'ss-v1.2.0';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/core/config.js', 'js/core/util.js', 'js/core/db.js', 'js/core/store.js', 'js/core/smart.js',
  'js/offers/sources.js', 'js/offers/service.js', 'js/offers/pricing.js',
  'js/sync/supabase.js', 'js/ui/components.js', 'js/ui/forms.js',
  'js/views/dashboard.js', 'js/views/offers.js', 'js/views/list.js', 'js/views/compare.js',
  'js/views/family.js', 'js/views/route.js', 'js/views/more.js', 'js/views/import.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // API-/Angebotsdaten, Supabase, Karten: nie aus dem SW-Cache (Aktualität!) – App cached selbst mit Zeitstempel
  if (url.origin !== location.origin) {
    if (url.hostname === 'esm.sh' || url.hostname === 'unpkg.com') {
      e.respondWith(caches.open(VERSION + '-lib').then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    }
    return;
  }
  if (url.pathname.includes('/api/') || url.pathname.includes('/.netlify/')) return; // Angebote immer frisch
  // App-Shell: Stale-while-revalidate
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit || c.match('index.html'));
    return hit || net;
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cl) => (cl[0] ? cl[0].focus() : self.clients.openWindow('./'))));
});

// مهام — service worker
// network-first for the shell (never serve a stale app), cache only as an offline fallback,
// and never touch API calls.
const CACHE = 'tm-shell-v1';
const SHELL = ['./index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.pathname.includes('/api/')) return;              // never cache API traffic
  if (url.origin !== location.origin) return;              // never cache other origins
  const isDoc = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isDoc) {
    e.respondWith(
      fetch(req).then((r) => {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
        return r;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }
  e.respondWith(
    fetch(req).then((r) => {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return r;
    }).catch(() => caches.match(req))
  );
});

// step 3 will add a push handler here

// ---- push (step 3) ----
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let body = 'عندك حاجة محتاجة منك. افتح مهام وشوف.';
    try {
      const r = await fetch('./api/push/due', { headers: { accept: 'application/json' } });
      if (r.ok) {
        const j = await r.json();
        if (j && j.text) body = String(j.text);
      }
    } catch (e) { }
    try {
      await caches.open('tm-push-log').then((c) => c.put('./__pushlog', new Response(JSON.stringify({ at: Date.now(), body }))));
    } catch (e) { }
    await self.registration.showNotification('مهام', {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: 'tm-reminder',
      renotify: true,
      data: { url: './index.html' },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow(event.notification.data?.url || './index.html');
  })());
});

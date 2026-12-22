// Unser Zuhause – Service Worker: Push + Offline
const CACHE = 'wz-v13';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-p192.png', './badge.png',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  const cdn = url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'fastly.jsdelivr.net';
  if (!same && !cdn) return;
  if (same){
    // Netzwerk zuerst (immer aktuell). Seitenaufruf: antwortet das Netz nicht in 1,5 s, sofort aus dem Speicher
    const nav = req.mode === 'navigate', check = url.search.includes('check=');
    const net = fetch(req, { cache: 'no-cache' }).then(async res => {
      if (res.ok && !check){ const copy = res.clone(); const c = await caches.open(CACHE); await c.put(nav ? './' : req, copy); }
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith((async () => {
      const cached = async () => check ? null : (await caches.match(req, { ignoreSearch: true })) || (nav ? await caches.match('./') : null);
      try {
        if (!nav) return await net;
        // App sofort aus dem Speicher zeigen, die neue Fassung wird im Hintergrund geholt (die App prüft version.json)
        if (req.cache !== 'reload' && req.cache !== 'no-cache'){ const c0 = await caches.match('./'); if (c0) return c0; }
        const first = await Promise.race([net, new Promise(r => setTimeout(() => r(null), 1500))]);
        return first || (await caches.match('./')) || await net;
      } catch (err) { return (await cached()) || Response.error(); }
    })());
  } else {
    // Bibliotheken: Speicher zuerst
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Unser Zuhause', {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag,
    icon: 'icon-192.png', badge: 'badge.png', vibrate: [80, 40, 80], data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list){
      if (c.url.startsWith(self.registration.scope)){ c.postMessage({ type: 'open', url }); return c.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});

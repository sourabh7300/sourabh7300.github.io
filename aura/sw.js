/* ============================================================================
   AURA service worker — v8: PWA app shell, offline fallback, API never cached.

   What it does
   1. INSTALL — precaches the app shell (aura.html, index.html, offline.html,
      the PWA manifest, the icons) so the installed app boots with no network.
   2. ACTIVATE — deletes every cache that is not this version, claims the clients.
   3. FETCH rules, in order:
      a. Anything that is not a same-origin GET is left to the browser, except a
         navigation. The backend host is explicitly NetworkOnly: an answer must
         never be served from an old cache.
      b. The AURA backend (https://aura-backend-jomj.onrender.com) is NetworkOnly
         for every method and path, including /v1/* chat, vision and voice turns.
      c. Camera and microphone data (MediaStream, blob URLs, media devices) never
         enter this worker: those requests are not HTTP.
      d. Navigations are NETWORK-FIRST: the newest build wins while online, the
         cached shell answers offline, and offline.html is the last resort.
      e. Same-origin static assets are CACHE-FIRST with a background refresh, so
         icons and pages load instantly and still update on the next visit.
      f. Cross-origin static assets (fonts, CDN scripts) are NETWORK-FIRST with a
         cache fallback. No backend response is stored.
   4. PUSH + notification click, unchanged from v4.
   5. KEEP-WARM: pings /v1/ping every 4 minutes so the Render service stays awake.

   Bump CACHE on every release. The page registers this file as ./sw.js.
   ============================================================================ */

const CACHE = 'aura-shell-v20';
const BRAIN = 'https://aura-backend-jomj.onrender.com';
const OFFLINE_PAGE = './offline.html';
const SHELL_ASSETS = [
  './',
  './index.html',
  './aura.html',
  './offline.html',
  './privacy-policy.html',
  './manifest.webmanifest',
  './assets/brand/aura-mark.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-192.png',
  './assets/icons/maskable-512.png'
];

/* every path on the backend host is a live answer: never read it from a cache */
function isBackend(url) {
  return url.hostname === 'aura-backend-jomj.onrender.com' || url.origin === BRAIN;
}

/* another AURA origin (the portfolio mirror) is live data too, not shell */
function isApiLike(req, url) {
  if (isBackend(url)) return true;
  if (req.method !== 'GET') return true;
  if (/^\/(v1|api)\//.test(url.pathname) && url.origin !== location.origin) return true;
  return false;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL_ASSETS.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isShell(req) {
  return req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  /* a. non-GET requests are the API's business: pass them through untouched */
  if (req.method !== 'GET' && !isShell(req)) return;

  /* b. the backend is NetworkOnly: a chat answer is never served stale */
  if (isApiLike(req, url)) return;

  /* d. NAVIGATION — NETWORK-FIRST, cached shell offline, offline.html last */
  if (isShell(req)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const offline = async () => {
        const hit = await c.match('aura.html', { ignoreSearch: true }) || await c.match('./', { ignoreSearch: true });
        if (hit) return hit;
        const page = await c.match(OFFLINE_PAGE, { ignoreSearch: true });
        /* last resort: offline — shell not cached yet. Reconnect once and reload. */
        return page || new Response('<h1 style="font-family:monospace">AURA offline — shell not cached yet. Reconnect once and reload.</h1>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      };
      try {
        const r = await fetch(req);
        if (r && r.ok) {
          c.put(new Request('./aura.html'), r.clone()).catch(() => {});
          return r;
        }
        return await offline();
      } catch (err) {
        return await offline();
      }
    })());
    return;
  }

  /* e. same-origin static assets — cache-first, refresh the copy in the background */
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req, { ignoreSearch: true });
      const net = fetch(req).then((r) => {
        if (r && r.ok && r.type === 'basic') c.put(req, r.clone()).catch(() => {});
        return r;
      }).catch(() => null);
      if (hit) { net.catch(() => {}); return hit; }
      const r = await net;
      return r || Response.error();
    })());
    return;
  }

  /* f. cross-origin static assets (fonts, CDN) — network-first with cache fallback */
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(req);
      if (r && r.ok && (r.type === 'cors' || r.type === 'basic')) c.put(req, r.clone()).catch(() => {});
      return r;
    } catch (err) {
      const hit = await c.match(req);
      return hit || Response.error();
    }
  })());
});

/* ---- WEB PUSH — a locked phone wakes this worker, not the page ---- */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { try { d = { body: e.data.text() }; } catch (e2) {} }
  const title = d.title || 'AURA mesh';
  const body = d.body || 'Order from the host';
  e.waitUntil((async () => {
    try {
      await self.registration.showNotification(title, {
        body: body, tag: d.tag || 'aura-mesh', renotify: true,
        icon: './assets/icons/icon-192.png', badge: './assets/icons/icon-192.png',
        vibrate: [140, 60, 140],
        data: { url: './', cmd: d.cmd || '', arg: d.arg || '', code: d.code || '', at: Date.now() }
      });
    } catch (err) { /* permission revoked — nothing else this worker can do */ }
    try {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      list.forEach((c) => c.postMessage({ type: 'aura-push', body: body, cmd: d.cmd || '', arg: d.arg || '' }));
    } catch (err) {}
  })());
});

self.addEventListener('notificationclick', (e) => {
  try { e.notification.close(); } catch (err) {}
  const d = (e.notification && e.notification.data) || {};
  e.waitUntil((async () => {
    try {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const hit = list.find((c) => c.url && c.url.indexOf(self.location.origin) === 0);
      if (hit) {
        try { await hit.focus(); } catch (err) {}
        hit.postMessage({ type: 'aura-push-click', cmd: d.cmd || '', arg: d.arg || '', code: d.code || '' });
        return;
      }
      const w = await self.clients.openWindow(d.url || './');
      if (w) w.postMessage({ type: 'aura-push-click', cmd: d.cmd || '', arg: d.arg || '', code: d.code || '' });
    } catch (err) {}
  })());
});

/* ---- keep-warm — the Render service sleeps after a quiet spell ---- */
function nap() { fetch(BRAIN + '/v1/ping', { mode: 'no-cors' }).catch(() => {}); }
setInterval(nap, 240000);
nap();

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') { self.skipWaiting(); return; }
  if (e.data === 'ping' || e.data === 'precache-now') {
    nap();
    caches.open(CACHE).then((c) => c.addAll(['./', './aura.html', OFFLINE_PAGE]).catch(() => {}));
  }
});

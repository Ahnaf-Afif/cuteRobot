// Service worker (generated at build time from scripts/sw-template.js).
// - Offline: the app shell and the MediaPipe models are cached on first load.
// - Updates: a new build installs in the background and waits; the page tells
//   it to take over when no study session is running.
// - Notifications: Focus Mode alerts (Android Chrome needs a service worker).
// It only ever talks to this site's own origin.
const VERSION = '__VERSION__';
const SHELL = `robo-shell-${VERSION}`;
const MODELS = 'robo-models-__MODEL_VERSION__';
const SHELL_FILES = __SHELL_FILES__;
const MODEL_FILES = __MODEL_FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await shell.addAll(SHELL_FILES);
    // big model files (~24 MB): their cache is kept across app updates and only
    // replaced when the model files themselves change
    const models = await caches.open(MODELS);
    for (const f of MODEL_FILES) {
      if (!(await models.match(f))) await models.add(f);
    }
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if ((k.startsWith('robo-shell-') && k !== SHELL) || (k.startsWith('robo-models-') && k !== MODELS)) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // the app is one page; ?vision=cpu etc. still get it
    e.respondWith(caches.match('./index.html', { cacheName: SHELL }).then((r) => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus();
      return self.clients.openWindow('./');
    }),
  );
});

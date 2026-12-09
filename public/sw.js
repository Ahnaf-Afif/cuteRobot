// Minimal service worker. For now it only lets Focus Mode show system
// notifications (Android Chrome requires a service worker for them) and brings
// the app to the front when one is tapped. Offline caching arrives in Phase 5.
// It makes no network requests of its own.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus();
      return self.clients.openWindow('./');
    }),
  );
});

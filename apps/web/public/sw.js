/*
 * Computer pop-ups (20261027038100): HandsFreeOS's service worker. It does two things and nothing else (no caching,
 * no offline pages):
 * - shows a push from the worker as the computer's own notification (apps/worker/src/push/payload.ts webPopupFor
 *   says what it carries): the same words as the phone, replacing an earlier one with the same tag;
 * - opens the screen it's about when pressed, in a HandsFreeOS tab that's already open if there is one. Only a path
 *   on this site is ever opened.
 */
/* global self, URL */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let popup = null;
  try {
    popup = event.data ? event.data.json() : null;
  } catch {
    popup = null;
  }
  if (!popup || typeof popup.title !== 'string') return;
  const path = typeof popup.path === 'string' && popup.path.startsWith('/') ? popup.path : '/app';
  event.waitUntil(
    self.registration.showNotification(popup.title, {
      body: typeof popup.body === 'string' ? popup.body : '',
      icon: '/icon.png',
      badge: '/icon.png',
      tag: typeof popup.tag === 'string' ? popup.tag : undefined,
      renotify: !popup.quiet && typeof popup.tag === 'string',
      silent: popup.quiet === true,
      timestamp: Date.now(),
      data: { path, notificationId: popup.notificationId ?? null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const path = typeof data.path === 'string' && data.path.startsWith('/') ? data.path : '/app';
  const url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const tab = open.find((c) => new URL(c.url).origin === self.location.origin);
      if (tab) {
        await tab.focus();
        if ('navigate' in tab) {
          try {
            await tab.navigate(url.href);
            return;
          } catch {
            // A tab this worker doesn't control can't be moved: open a new one instead.
          }
        }
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});

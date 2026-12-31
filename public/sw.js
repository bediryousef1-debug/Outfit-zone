/* Outfit Zone — order notification service worker.
 *
 * Runs in the background so a new-order notification still arrives when no tab
 * of the store is open (the browser itself must be running). The server sends
 * the payload; this file only displays it and opens the dashboard on click.
 */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { title: 'طلب جديد', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'طلب جديد';
  const options = {
    body: data.body || '',
    icon: '/brand/favicon-192.png',
    badge: '/brand/favicon-48.png',
    tag: data.tag || 'outfit-zone-order',
    renotify: true,
    requireInteraction: true,
    dir: 'rtl',
    lang: 'ar',
    data: { url: data.url || '/admin/orders' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target =
    (event.notification.data && event.notification.data.url) || '/admin/orders';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of clientList) {
        if (client.url.includes('/admin') && 'focus' in client) {
          await client.focus();
          if ('navigate' in client) {
            try {
              await client.navigate(target);
            } catch (error) {
              /* older clients cannot navigate; focusing is enough */
            }
          }
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(target);
      }
    })()
  );
});

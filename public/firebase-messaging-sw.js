/* Firebase Cloud Messaging background push handler (NUMBLI) */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'NUMBLI', body: event.data.text() } };
  }
  const notification = payload.notification || payload.data || {};
  const title = notification.title || 'NUMBLI';
  const options = {
    body: notification.body || 'Time for your daily training session.',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: (payload.data && payload.data.tag) || 'numbli-notification',
    data: {
      url: (payload.data && payload.data.url) || '/',
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

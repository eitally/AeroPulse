/* eslint-disable no-restricted-globals */
// MeetReady Service Worker Web Push & Notification Click Handler

function sanitizeTargetUrl(raw) {
  if (typeof raw !== 'string') return '/?openMessages=1';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/?openMessages=1';
  }
  return trimmed;
}

// Purge stale runtime HTML/asset caches on SW activation so fresh deployments never serve an old index.html
self.addEventListener('activate', (event) => {
  const staleCaches = [
    'meetready-pages-network-first-v1',
    'thresh-ui-assets-network-first-v3',
    'aeropulse-ui-assets-swr',
  ];
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => staleCaches.includes(key))
          .map((key) => caches.delete(key).catch(() => false))
      )
    )
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'MeetReady Team Update',
    body: 'Open MeetReady to read your new message.',
    url: '/?openMessages=1',
    tag: 'thresh-team-message',
    isEmergency: false,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: String(parsed.title || payload.title),
          body: String(parsed.body || payload.body),
          url: sanitizeTargetUrl(parsed.url || payload.url),
          tag: String(parsed.tag || payload.tag),
          isEmergency: Boolean(parsed.isEmergency),
        };
      }
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = String(text).slice(0, 140);
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: Boolean(payload.isEmergency),
      requireInteraction: Boolean(payload.isEmergency),
      data: { url: sanitizeTargetUrl(payload.url) },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const safeUrl = sanitizeTargetUrl(
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/?openMessages=1'
  );

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windowClients) => {
        for (const client of windowClients) {
          if (!client || !('focus' in client)) continue;
          try {
            if (new URL(client.url).origin !== self.location.origin) continue;
          } catch {
            continue;
          }
          await client.focus();
          if ('postMessage' in client) {
            client.postMessage({ type: 'THRESH_OPEN_URL', url: safeUrl });
          }
          return client;
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(safeUrl);
        }
        return undefined;
      })
  );
});

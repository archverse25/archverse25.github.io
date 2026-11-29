self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() || {};
  } catch {
    // Хоосон мэдэгдэл ирвэл ерөнхий сануулга харуулна.
  }
  const tab = data.tab === 'notifications' ? 'notifications' : 'home';
  event.waitUntil(self.registration.showNotification('Монита', {
    body: tab === 'notifications' ? 'Шинэ мэдэгдэл ирлээ.' : 'Шинэ нэргүй захидал ирлээ.',
    icon: new URL('./icons/icon-192.png', self.registration.scope).href,
    tag: typeof data.tag === 'string' ? data.tag : 'monita',
    data: { tab },
  }));
});

self.addEventListener('notificationclick', (event) => {
  const tab = event.notification.data?.tab === 'notifications' ? 'notifications' : 'home';
  const url = new URL('./#' + tab, self.registration.scope);
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((client) => {
      const current = new URL(client.url);
      return current.origin === url.origin && current.pathname === url.pathname;
    });
    if (existing) {
      const opened = await existing.navigate(url.href);
      if (opened) return opened.focus();
    }
    return self.clients.openWindow(url.href);
  })());
});

/* Service worker Management Hub — menerima Web Push (includes/webpush.php) lalu menampilkan notifikasi sistem,
   walau HP terkunci / browser & aplikasi ditutup. Klik notifikasi → buka halaman tujuannya (tab yang ada dipakai ulang).
   Didaftarkan oleh assets/js/notif.js. Di Vercel dilayani lewat rute /sw.js (vercel.json). */
'use strict';

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  var url = new URL(d.url || './', self.registration.scope).href;
  // Halaman aplikasi yang sedang terbuka → muat ulang lonceng saat itu juga (assets/js/notif.js)
  self.clients.matchAll({ type: 'window' }).then(function (cs) { cs.forEach(function (c) { c.postMessage({ mhPush: d.id || true }); }); });
  e.waitUntil(self.registration.showNotification(d.title || 'Visual Production', {
    body: d.body || '',
    icon: 'assets/img/icon/android-chrome-192x192.png',
    badge: 'assets/img/icon/badge-96.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    vibrate: [80, 40, 80],
    data: { url: url, id: d.id || null }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) {
        return c.focus().then(function (w) { return w && w.navigate ? w.navigate(url) : w; });
      }
    }
    return self.clients.openWindow(url);
  }));
});

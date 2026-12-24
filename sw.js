const C = 'mathscan-v17';
const FILES = ['./', 'index.html', 'css/main.css', 'js/app.js', 'js/storage/database.js', 'js/image/vision.js', 'js/pdf/exporter.js', 'js/camera/camera-manager.js', 'manifest.json', 'js/vendor/opencv.js', 'assets/icon-192.png', 'assets/icon-512.png'];
self.oninstall = e => e.waitUntil(caches.open(C).then(async c => {
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  await self.skipWaiting();
}));
self.onactivate = e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== C).map(n => caches.delete(n)))).then(() => clients.claim()));
self.onfetch = e => e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));

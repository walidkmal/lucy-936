/* eslint-disable no-restricted-globals */
/**
 * service worker — الشل بس.
 *
 * اللي بيتخزن: الأصول الثابتة (سكربتات وأسلوب وخطوط وصور) عشان اللوحة تفتح
 * بسرعة لو النت ضعيف.
 * اللي ما بيتخزنش أبدًا: أي طلب لـ/api (بيانات المستخدم) وأي صفحة HTML —
 * عشان ما تبقاش فيه نسخة قديمة من أرقامه أو خططه على الجهاز.
 */
const CACHE = 'lucy-shell-v1';
const SHELL = ['/', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // بيانات المستخدم: مفيش كاش خالص
  if (url.pathname.startsWith('/api/')) return;
  const dest = req.destination;
  if (dest === 'script' || dest === 'style' || dest === 'font' || dest === 'image') {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || net;
      }),
    );
  }
});

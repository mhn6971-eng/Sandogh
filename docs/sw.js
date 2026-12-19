/**
 * Service Worker صندوق شب‌زنده‌داران — ساده و امن:
 * - همهٔ درخواست‌ها «شبکه اول» هستند تا نسخهٔ جدید همیشه زودتر دیده شود.
 * - اگر اینترنت نبود، از کشِ آخرین نسخهٔ سالم استفاده می‌شود (کار آفلاین).
 * - نسخهٔ جدید (پیام SKIP_WAITING) در بار باز شدن بعدی برنامه خودکار اعمال می‌شود؛ در طول کار، با نوار «بروزرسانی» و تأیید کاربر.
 */
const CACHE_NAME = 'sandogh-cache-v1';

self.addEventListener('install', () => {
  // عمداً skipWaiting نمی‌کنیم؛ اعمال نسخهٔ جدید با تأیید کاربر است.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        // برای صفحه‌ها: نسخهٔ کش‌شدهٔ صفحهٔ اصلی
        if (request.mode === 'navigate') {
          const root = await cache.match('/');
          if (root) return root;
        }
        return new Response('آفلاین', { status: 503, statusText: 'Offline' });
      }
    })(),
  );
});

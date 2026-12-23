/**
 * Service Worker صندوق شب‌زنده‌داران — ساده و امن:
 * - درخواست‌ها «شبکه اول» هستند تا نسخهٔ جدید همیشه زودتر دیده شود.
 * - اگر سایت جواب نداد (قطع، خطا یا بیش از ۵ ثانیه معطلی)، آخرین نسخهٔ سالم از کش می‌آید؛
 *   همین نسخه است که برنامه را به آدرس پشتیبان می‌برد (src/shared/domain/mirror.ts).
 * - version.json هرگز از اینجا رد نمی‌شود؛ وگرنه سایتِ قطع «سالم» دیده می‌شود.
 * - به‌روزرسانی جدید خودکار جایگزین نمی‌شود؛ بعد از تأیید کاربر (پیام SKIP_WAITING) اعمال می‌گردد.
 */
const CACHE_NAME = 'sandogh-cache-v2';
const NETWORK_WAIT_MS = 5000;

/** صفحهٔ اول و فایل‌های لازم برای بالا آمدنش — تا یک بار باز کردن برنامه هم کافی باشد */
async function precacheShell() {
  const root = self.registration.scope;
  const response = await fetch(root, { cache: 'no-store' });
  if (!response.ok) return;
  const html = await response.clone().text();
  const cache = await caches.open(CACHE_NAME);
  await cache.put(root, response);
  const files = new Set([...html.matchAll(/(?:src|href)="([^"]*\/_expo\/static\/[^"]+)"/g)].map((m) => new URL(m[1], root).href));
  await Promise.all([...files].map((url) => cache.add(url).catch(() => {})));
}

self.addEventListener('install', (event) => {
  // عمداً skipWaiting نمی‌کنیم؛ اعمال نسخهٔ جدید با تأیید کاربر است.
  event.waitUntil(precacheShell().catch(() => {}));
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
  if (url.pathname.endsWith('/version.json')) return;

  const isPage = request.mode === 'navigate';

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: isPage });
      // نام این فایل‌ها با محتوایشان عوض می‌شود؛ نسخهٔ کش هیچ‌وقت کهنه نیست
      if (cached && url.pathname.includes('/_expo/static/')) return cached;
      // برای صفحه‌ها: نسخهٔ کش‌شدهٔ صفحهٔ اصلی
      const fallback = cached || (isPage ? await cache.match(self.registration.scope) : undefined);

      const network = fetch(request).then((response) => {
        if (response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      });
      network.catch(() => {});

      let timer;
      try {
        const response = await (fallback
          ? Promise.race([
              network,
              new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('timeout')), NETWORK_WAIT_MS);
              }),
            ])
          : network);
        // سایت خطا داد (مثلاً ۴۰۴ یا ۵۰۰) ولی همین صفحه قبلاً سالم باز شده است
        if (!response.ok && response.type !== 'opaqueredirect' && isPage && cached) return cached;
        return response;
      } catch {
        return fallback || new Response('آفلاین', { status: 503, statusText: 'Offline' });
      } finally {
        clearTimeout(timer);
      }
    })(),
  );
});

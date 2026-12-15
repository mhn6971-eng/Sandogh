/**
 * آدرس‌های برنامه (اصلی + پشتیبان) — «ریداندانت».
 * هر دو آدرس از یک نسخهٔ کد ساخته می‌شوند (workflow یکی است) و با یک پایگاه داده
 * (Supabase، با همان توکن همگام‌سازی) همگام می‌شوند؛ پس داده‌ها یکی هستند.
 *
 * اگر آدرس فعلی در دسترس نباشد، برنامه (فقط وب) به آدرس بعدی می‌رود.
 * این بخش خالص است (بدون react-native) تا در تست‌های Node هم قابل اجرا باشد.
 */

export const SITE_ADDRESSES = [
  'https://mhn6971-eng.github.io/Sandogh/', // اصلی — GitHub Pages
  'https://sandogh-backup.mhn6971.workers.dev/', // پشتیبان — Cloudflare
] as const;

/** مهلت پاسخ هر آدرس (میلی‌ثانیه) */
export const PROBE_TIMEOUT_MS = 5000;

/** کلید sessionStorage: در این بازدید یک‌بار جابه‌جا شده‌ایم (جلوگیری از رفت‌وبرگشت) */
export const FAILOVER_FLAG_KEY = 'sandogh:failover:done';

/** شمارهٔ آدرسی که الان روی آن هستیم؛ -1 اگر هیچ‌کدام نیست (مثل localhost یا نسخهٔ ویندوز) */
export function currentSiteIndex(href: string): number {
  let origin: string;
  try {
    origin = new URL(href).origin;
  } catch {
    return -1;
  }
  return SITE_ADDRESSES.findIndex((addr) => new URL(addr).origin === origin);
}

/** آدرس بعدی برای امتحان، به ترتیب (از آدرس فعلی شروع می‌شود و دور می‌زند) */
export function fallbackOrder(current: number): number[] {
  const n = SITE_ADDRESSES.length;
  const order: number[] = [];
  for (let i = 1; i < n; i++) order.push((current + i) % n);
  return order;
}

/** آیا آدرس در دسترس است؟ (پاسخ opaque با no-cors فقط نشان می‌دهد شبکه به سرور رسیده) */
export async function isReachable(base: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    await fetch(`${base}version.json?ts=${Date.now()}`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: ctrl.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * اگر آدرس فعلی جواب نمی‌دهد و آدرس دیگری جواب می‌دهد، کاربر را به آن می‌فرستد.
 * در حالت آفلاین (هیچ‌کدام جواب ندهند) کاری نمی‌کند؛ برنامه از کش کار می‌کند.
 */
export async function failoverIfUnreachable(storage: Pick<Storage, 'getItem' | 'setItem'>, navigate: (href: string) => void): Promise<boolean> {
  const here = currentSiteIndex(globalThis.location?.href ?? '');
  if (here < 0) return false;
  if (storage.getItem(FAILOVER_FLAG_KEY) === '1') return false;
  if (await isReachable(SITE_ADDRESSES[here])) return false;
  for (const idx of fallbackOrder(here)) {
    if (await isReachable(SITE_ADDRESSES[idx])) {
      storage.setItem(FAILOVER_FLAG_KEY, '1');
      navigate(SITE_ADDRESSES[idx]);
      return true;
    }
  }
  return false;
}

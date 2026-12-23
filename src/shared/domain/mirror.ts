/**
 * آدرس‌های برنامه (اصلی + پشتیبان) — «ریداندانت».
 * همهٔ آدرس‌ها از یک نسخهٔ کد ساخته می‌شوند (workflow یکی است) و با یک پایگاه داده
 * (Supabase، با همان توکن همگام‌سازی) همگام می‌شوند؛ پس داده‌ها یکی هستند.
 *
 * اگر آدرس فعلی در دسترس نباشد، برنامه (فقط وب) به اولین آدرس سالم از بالای همین فهرست می‌رود.
 * این بخش خالص است (بدون react-native) تا در تست‌های Node هم قابل اجرا باشد.
 */

export const SITE_ADDRESSES = [
  'https://mhn6971-eng.github.io/Sandogh/', // اصلی — GitHub Pages
  'https://sandogh-backup.mhn6971.workers.dev/', // پشتیبان اول — Cloudflare
  'https://superlative-pegasus-458f72.netlify.app/', // پشتیبان دوم — Netlify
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

/** آدرس‌های دیگر برای امتحان، همیشه به ترتیب فهرست (اصلی همیشه مقدم است) */
export function fallbackOrder(current: number): number[] {
  return SITE_ADDRESSES.map((_, i) => i).filter((i) => i !== current);
}

/**
 * آیا آدرس در دسترس است؟
 * برای آدرس‌های دیگر، پاسخ opaque (no-cors) فقط نشان می‌دهد شبکه به سرور رسیده.
 * برای آدرس فعلی وضعیت پاسخ هم دیده می‌شود: خطای سایت یا پاسخ 503 «آفلاین» از sw.js یعنی قطع.
 */
export async function isReachable(base: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}version.json?ts=${Date.now()}`, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: ctrl.signal,
    });
    return res.type === 'opaque' || res.ok;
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

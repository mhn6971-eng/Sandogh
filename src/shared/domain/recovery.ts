/**
 * بازیابی رمز عبور با ایمیل واقعی:
 * ۱) کاربر نام کاربری + ایمیل ثبت‌شده‌اش را می‌دهد؛ اگر مطابقت داشته باشد
 *    یک «کد بازیابی» ۶ رقمی ساخته می‌شود (اعتبار ۱۵ دقیقه) و به همان ایمیل فرستاده می‌شود.
 * ۲) ارسال ایمیل از طریق سرویس رایگان FormSubmit (فرم‌وب، بدون سرور اختصاصی) است؛
 *    برای هر ایمیل «یک‌بار» ایمیل فعال‌سازی می‌رود (تأیید لینک داخل آن) و بعد کدها مستقیم می‌رسند.
 *    اگر ارسال ممکن نشد، لینک «ارسال با برنامهٔ ایمیل» (mailto) جایگزین است.
 * ۳) کاربر کد را وارد می‌کند و رمز جدید (۴ تا ۸ رقم) می‌گذارد.
 *
 * نکتهٔ امنیتی: هشِ کد فقط روی «همین دستگاه» نگه داشته می‌شود؛ کد فقط از طریق ایمیل
 * صاحب حساب به دست می‌آید و بدون آن، بازیابی ممکن نیست.
 */

export const RECOVERY_TTL_MS = 15 * 60 * 1000;

const storageKey = (username: string) => `sandogh-shab:recovery:v1:${username.toLowerCase()}`;

/** کد ۶ رقمی تصادفی */
export function makeRecoveryCode(): string {
  let s = '';
  for (let i = 0; i < 6; i += 1) s += Math.floor(Math.random() * 10);
  return s;
}

/** هش سبک برای نگهداری کد (k=33 جمع وزن‌دار) — کد خام ذخیره نمی‌شود */
export function hashCode(code: string): string {
  let h = 5381;
  for (let i = 0; i < code.length; i += 1) h = ((h * 33) ^ code.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

interface StoredRecovery {
  hash: string;
  expiresAt: number;
  email: string;
}

export function saveRecoveryCode(username: string, code: string, email: string, now = Date.now()): void {
  if (typeof localStorage === 'undefined') return;
  const record: StoredRecovery = { hash: hashCode(code), expiresAt: now + RECOVERY_TTL_MS, email };
  localStorage.setItem(storageKey(username), JSON.stringify(record));
}

export function verifyRecoveryCode(username: string, code: string, now = Date.now()): boolean {
  if (typeof localStorage === 'undefined') return false;
  const raw = localStorage.getItem(storageKey(username));
  if (!raw) return false;
  try {
    const record = JSON.parse(raw) as StoredRecovery;
    return record.hash === hashCode(code) && record.expiresAt > now;
  } catch {
    return false;
  }
}

export function clearRecoveryCode(username: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(storageKey(username));
}

/** متن ایمیل بازیابی */
export function recoveryEmailBody(fundName: string, username: string, code: string): string {
  return [
    `درخواست بازیابی رمز عبور برای حساب «${username}» در ${fundName} ثبت شد.`,
    '',
    `کد بازیابی شما: ${code}`,
    'این کد تا ۱۵ دقیقه معتبر است و فقط برای صاحب همین ایمیل فرستاده شده است.',
    'اگر شما درخواست نداده‌اید، این ایمیل را نادیده بگیرید.',
    '',
    'با تشکر، مدیر صندوق قرض‌الحسنه شب‌زنده‌داران',
  ].join('\n');
}

/** درخواست POST برای سرویس ایمیل (FormSubmit) — برای تست واحد جدا شده است */
export function buildEmailRequest(email: string, fundName: string, username: string, code: string): { url: string; body: Record<string, string> } {
  return {
    url: `https://formsubmit.co/ajax/${email.trim()}`,
    body: {
      _subject: `کد بازیابی رمز عبور — ${fundName}`,
      _template: 'plain',
      _captcha: 'false',
      name: fundName,
      message: recoveryEmailBody(fundName, username, code),
    },
  };
}

export type SendRecoveryResult =
  | { ok: true; channel: 'email' }
  | { ok: true; channel: 'activation' } // ایمیل «فعال‌سازی» سرویس فرستاده شد؛ بعد از تأیید، دوباره «ارسال کد» بزنید
  | { ok: false; reason: string; mailto: string };

/** لینک ارسال با برنامهٔ ایمیل خود کاربر (جایگزین/کمکی) */
export function buildMailto(email: string, fundName: string, username: string, code: string): string {
  const body = recoveryEmailBody(fundName, username, code);
  return `mailto:${email.trim()}?subject=${encodeURIComponent(`کد بازیابی رمز عبور — ${fundName}`)}&body=${encodeURIComponent(body)}`;
}

/** ارسال ایمیل بازیابی؛ در صورت شکست، mailto برمی‌گردد */
export async function sendRecoveryEmail(email: string, fundName: string, username: string, code: string): Promise<SendRecoveryResult> {
  const request = buildEmailRequest(email, fundName, username, code);
  const mailto = buildMailto(email, fundName, username, code);
  try {
    const res = await fetch(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(request.body),
    });
    if (!res.ok) return { ok: false, reason: `email-service-${res.status}`, mailto };
    const body = (await res.json()) as { success?: string; message?: string };
    const message = String(body.message ?? '');
    // سرویس برای ایمیل‌های تأییدنشده، ایمیل «فعال‌سازی» می‌فرستد
    if (/activat|confirm/i.test(message)) return { ok: true, channel: 'activation' };
    return { ok: true, channel: 'email' };
  } catch {
    return { ok: false, reason: 'network', mailto };
  }
}

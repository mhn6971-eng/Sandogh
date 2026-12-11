/**
 * ورود با اثر انگشت (WebAuthn — احراز هویت داخلی دستگاه).
 * - برای همهٔ نقش‌ها: عضو · مدیر · حسابدار.
 * - بعد از فعال‌سازی، ورود مجدد فقط با اثر انگشت (بدون نام کاربری/رمز).
 * - اگر دستگاه اثر انگشت نداشته باشد، ورود با رمز عبور مثل قبل کار می‌کند.
 * رکورد فعال‌سازی روی همان دستگاه می‌ماند؛ با خروج از حساب پاک نمی‌شود.
 */

const BIO_KEY = 'sandogh-shab:bio:v2';
const DISMISS_KEY = 'sandogh-shab:bio:dismissed-v2';

export interface BioRecord {
  credentialId: string;
  username: string;
}

const encoder = new TextEncoder();

function b64urlEncode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function textBytes(s: string): ArrayBuffer {
  const e = encoder.encode(s);
  return e.buffer as ArrayBuffer;
}

function randomChallenge(): ArrayBuffer {
  const c = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(c);
  else for (let i = 0; i < c.length; i++) c[i] = Math.floor(Math.random() * 256);
  return c.buffer as ArrayBuffer;
}

/** آیا این دستگاه/مرورگر از اثر انگشت پشتیبانی می‌کند؟ */
export function isBioSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { PublicKeyCredential?: unknown }).PublicKeyCredential === 'function' &&
    typeof navigator !== 'undefined' &&
    !!navigator.credentials
  );
}

/** بررسی دقیق‌تر: آیا احراز هویت داخلی دستگاه (اثر انگشت/چهره/PIN) در دسترس است؟ */
export async function isBioDeviceAvailable(): Promise<boolean> {
  if (!isBioSupported()) return false;
  try {
    const PK = window.PublicKeyCredential as unknown as {
      isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean>;
    };
    if (typeof PK.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PK.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return true;
  }
}

/** رکورد فعال‌شدهٔ این دستگاه */
export function readBio(): BioRecord | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BIO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BioRecord> | null;
    if (parsed && typeof parsed.credentialId === 'string' && typeof parsed.username === 'string') {
      return { credentialId: parsed.credentialId, username: parsed.username };
    }
    return null;
  } catch {
    return null;
  }
}

export function isBioDismissed(): boolean {
  return typeof localStorage !== 'undefined' && localStorage.getItem(DISMISS_KEY) === '1';
}

export function dismissBioPrompt(): void {
  if (typeof localStorage !== 'undefined') localStorage.setItem(DISMISS_KEY, '1');
}

export function clearBio(): void {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(BIO_KEY);
}

/** رکورد قدیمی (نسخهٔ ۱ — غیرقابل‌کشف، در اندروید جدید کار نمی‌کند) — فقط برای پیشنهاد فعال‌سازی مجدد */
export function readLegacyBio(): BioRecord | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem('sandogh-shab:bio:v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BioRecord> | null;
    if (parsed && typeof parsed.credentialId === 'string' && typeof parsed.username === 'string') {
      return { credentialId: parsed.credentialId, username: parsed.username };
    }
    return null;
  } catch {
    return null;
  }
}

/** بعد از فعال‌سازی مجدد، رکورد قدیمی پاک می‌شود */
export function clearLegacyBio(): void {
  if (typeof localStorage !== 'undefined') localStorage.removeItem('sandogh-shab:bio:v1');
}

type BioResult = { ok: true; username: string } | { ok: false; error: string };

/** فعال‌سازی اثر انگشت برای کاربر جاری (یک بار روی هر دستگاه) */
export async function bioEnroll(username: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isBioSupported()) return { ok: false, error: 'این دستگاه از ورود با اثر انگشت پشتیبانی نمی‌کند.' };
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: { name: 'صندوق قرض‌الحسنه شب‌زنده‌داران', id: window.location.hostname },
        user: { id: textBytes(username), name: username, displayName: username },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          // پاسکی قابل‌کشف — بدون این، Credential Manager اندروید جدید اثر انگشت را پیدا نمی‌کند
          // (خطای «هیچ گذرواژه‌ای وجود ندارد») و ورود با اثر انگشت شکست می‌خورد.
          requireResidentKey: true,
          residentKey: 'required',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as { id?: ArrayBuffer } | null;
    if (!cred || !cred.id) return { ok: false, error: 'فعال‌سازی انجام نشد؛ دوباره تلاش کنید.' };
    const record: BioRecord = { credentialId: b64urlEncode(cred.id), username };
    localStorage.setItem(BIO_KEY, JSON.stringify(record));
    localStorage.removeItem('sandogh-shab:bio:v1');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: bioError(e) };
  }
}

/** تأیید با اثر انگشت — نام کاربریِ انتخاب‌شده را برمی‌گرداند.
 *  جریان «پاسکی قابل‌کشف»: بدون allowCredentials تا Credential Manager اندروید
 *  پاسکی سایت را نشان دهد (با allowCredentials گاهی خطای «هیچ گذرواژه‌ای وجود ندارد» می‌داد). */
export async function bioVerify(): Promise<BioResult> {
  const record = readBio();
  if (!record) return { ok: false, error: 'ورود با اثر انگشت فعال نیست؛ از تنظیمات فعالش کنید.' };
  if (!isBioSupported()) return { ok: false, error: 'این دستگاه از ورود با اثر انگشت پشتیبانی نمی‌کند.' };
  try {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(),
        userVerification: 'required',
        timeout: 60_000,
      },
    })) as { response?: { userHandle?: ArrayBuffer | null } } | null;
    let username = record.username;
    const handle = cred?.response?.userHandle;
    if (handle) {
      try {
        const decoded = new TextDecoder().decode(handle);
        if (decoded) username = decoded;
      } catch {
        // رمزگشایی userHandle شکست بخورد؛ نام کاربری رکورد محلی
      }
    }
    return { ok: true, username };
  } catch (e) {
    return { ok: false, error: bioError(e) };
  }
}

function bioError(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  const msg = e instanceof Error ? e.message : '';
  if (name === 'NotAllowedError') {
    if (/no.+credential|not.?found/i.test(msg)) {
      return 'گوگل هنوز اثر انگشت این سایت را نشناخته؛ اول «فعال‌سازی مجدد اثر انگشت» را بزنید.';
    }
    return 'تأیید انجام نشد؛ انگشت خود را دوباره روی حسگر بگذارید.';
  }
  if (name === 'NotSupportedError' || name === 'InvalidStateError') return 'این دستگاه از ورود با اثر انگشت پشتیبانی نمی‌کند.';
  return 'تأیید اثر انگشت انجام نشد؛ با رمز عبور وارد شوید.';
}

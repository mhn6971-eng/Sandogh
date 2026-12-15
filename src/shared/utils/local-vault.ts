/**
 * پشتیبان رمزدار محلی با «کلید اصلی» و دو قفل:
 * - داده‌ها با یک کلید تصادفی (کلید اصلی) رمزنگاری می‌شوند.
 * - همان کلید اصلی دو بار قفل می‌شود: یک بار با رمز ورود، یک بار با «کد بازیابی».
 * پس اگر رمز ورود عوض یا فراموش شد، با کد بازیابی همچنان می‌توان پشتیبان را باز کرد.
 * فقط Web Crypto استفاده می‌شود (مرورگر و Node 20+).
 */

const VAULT_VERSION = 2;
const PBKDF2_ITERATIONS = 310_000;
/** کد بازیابی: ۲۰ کاراکتر از الفبای بدون حروف مبهم (بدون 0/O/1/I) */
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface WrappedKey {
  salt: string;
  iv: string;
  key: string;
}

export interface VaultFile {
  format: 'sandogh-vault';
  version: number;
  createdAt: string;
  iterations: number;
  iv: string;
  data: string;
  byPassword: WrappedKey;
  byRecovery: WrappedKey;
}

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** کد بازیابی خوانا با گروه‌بندی، مثل ABCD-EFGH-JKLM-NPQR-STUV */
export function generateRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let raw = '';
  for (const b of bytes) raw += RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length];
  return raw.match(/.{1,4}/g)!.join('-');
}

function normalizeRecovery(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function kekFrom(secret: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function wrap(masterRaw: Uint8Array, secret: string, iterations: number): Promise<WrappedKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const kek = await kekFrom(secret, salt, iterations);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, kek, masterRaw as BufferSource);
  return { salt: toB64(salt), iv: toB64(iv), key: toB64(new Uint8Array(ct)) };
}

async function unwrap(w: WrappedKey, secret: string, iterations: number): Promise<CryptoKey | null> {
  try {
    const kek = await kekFrom(secret, fromB64(w.salt), iterations);
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(w.iv) as BufferSource }, kek, fromB64(w.key) as BufferSource);
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  } catch {
    return null;
  }
}

/**
 * رمزنگاری پشتیبان. خروجی: متن فایل و کد بازیابی (فقط همین یک بار نمایش داده شود).
 * اگر recoveryCode داده نشود، یک کد تازه ساخته می‌شود.
 */
export async function encryptVault(
  plainText: string,
  password: string,
  recoveryCode: string = generateRecoveryCode(),
  now: Date = new Date(),
): Promise<{ file: string; recoveryCode: string }> {
  if (!password) throw new Error('vault-password-empty');
  const masterRaw = crypto.getRandomValues(new Uint8Array(32));
  const master = await crypto.subtle.importKey('raw', masterRaw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, master, new TextEncoder().encode(plainText));
  const file: VaultFile = {
    format: 'sandogh-vault',
    version: VAULT_VERSION,
    createdAt: now.toISOString(),
    iterations: PBKDF2_ITERATIONS,
    iv: toB64(iv),
    data: toB64(new Uint8Array(ct)),
    byPassword: await wrap(masterRaw, password, PBKDF2_ITERATIONS),
    byRecovery: await wrap(masterRaw, normalizeRecovery(recoveryCode), PBKDF2_ITERATIONS),
  };
  return { file: JSON.stringify(file), recoveryCode };
}

/** باز کردن با رمز ورود یا کد بازیابی؛ null یعنی رمز/کد اشتباه یا فایل خراب */
export async function decryptVault(fileText: string, secret: string): Promise<string | null> {
  try {
    const file = JSON.parse(fileText) as Partial<VaultFile>;
    if (file.format !== 'sandogh-vault' || file.version !== VAULT_VERSION || !file.iterations) return null;
    if (!file.iv || !file.data || !file.byPassword || !file.byRecovery) return null;
    const iterations = file.iterations;
    const master =
      (await unwrap(file.byPassword, secret, iterations)) ??
      (await unwrap(file.byRecovery, normalizeRecovery(secret), iterations));
    if (!master) return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) as BufferSource }, master, fromB64(file.data) as BufferSource);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

/* ——— پشتیبان خودکار: رمزنگاری با «کلید دستگاه» (غیرقابل‌استخراج، داخل IndexedDB همین مرورگر) ——— */

export const DEVICE_VAULT_FORMAT = 'sandogh-device-vault';

export async function createDeviceKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptWithDeviceKey(plainText: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plainText));
  return JSON.stringify({ format: DEVICE_VAULT_FORMAT, version: 1, savedAt: new Date().toISOString(), iv: toB64(iv), data: toB64(new Uint8Array(ct)) });
}

export async function decryptWithDeviceKey(fileText: string, key: CryptoKey): Promise<string | null> {
  try {
    const f = JSON.parse(fileText) as { format?: string; iv?: string; data?: string };
    if (f.format !== DEVICE_VAULT_FORMAT || !f.iv || !f.data) return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(f.iv) as BufferSource }, key, fromB64(f.data) as BufferSource);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

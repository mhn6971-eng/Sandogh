/**
 * پشتیبان رمزدار محلی (مرحلهٔ ۱ آفلاین):
 * داده‌ها با کلیدی که از رمز ورود (PBKDF2-SHA256) ساخته می‌شود، با AES-GCM رمزنگاری می‌شوند.
 * فقط از Web Crypto استفاده می‌شود (در مرورگر و Node 20+ موجود است).
 */

const VAULT_VERSION = 1;
const PBKDF2_ITERATIONS = 310_000;

export interface VaultFile {
  format: 'sandogh-vault';
  version: number;
  createdAt: string;
  iterations: number;
  salt: string;
  iv: string;
  data: string;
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

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptVault(plainText: string, password: string, now: Date = new Date()): Promise<string> {
  if (!password) throw new Error('vault-password-empty');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(plainText));
  const file: VaultFile = {
    format: 'sandogh-vault',
    version: VAULT_VERSION,
    createdAt: now.toISOString(),
    iterations: PBKDF2_ITERATIONS,
    salt: toB64(salt),
    iv: toB64(iv),
    data: toB64(new Uint8Array(ct)),
  };
  return JSON.stringify(file);
}

/** خروجی: متن اصلی، یا null اگر رمز اشتباه یا فایل خراب باشد */
export async function decryptVault(fileText: string, password: string): Promise<string | null> {
  try {
    const file = JSON.parse(fileText) as Partial<VaultFile>;
    if (file.format !== 'sandogh-vault' || file.version !== VAULT_VERSION) return null;
    if (!file.salt || !file.iv || !file.data || !file.iterations) return null;
    const key = await deriveKey(password, fromB64(file.salt), file.iterations);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv) as BufferSource }, key, fromB64(file.data) as BufferSource);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

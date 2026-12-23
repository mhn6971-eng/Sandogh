/**
 * سرور یدک (cloudflare/standby) — فقط وقتی سرور اصلی جواب ندهد، برای ورود و مشاهده؛
 * و پشتیبان‌های خودکار روزانه برای حسابدار.
 * رمز از دستگاه بیرون نمی‌رود: هش bcrypt همین‌جا حساب و با نسخهٔ سرور مقایسه می‌شود.
 */
import bcrypt from 'bcryptjs';

import { baseUrl, SUPABASE_PUBLISHABLE_KEY } from '@/shared/utils/supabase-auth';
import { timeoutFetch } from '@/shared/utils/timeout-fetch';

export const STANDBY_URL = 'https://sandogh-standby.mhn6971.workers.dev';
const WAIT_MS = 15_000;

export type StandbyError = 'network' | 'invalid' | 'locked' | 'must-change' | 'not-ready' | 'forbidden' | 'server';
export type StandbyResult<T> = { ok: true; value: T } | { ok: false; error: StandbyError };

const KNOWN: readonly string[] = ['invalid', 'locked', 'must-change', 'not-ready', 'forbidden'];

export const STANDBY_ERRORS: Record<StandbyError, string> = {
  network: 'سرور جواب نمی‌دهد یا اینترنت قطع است؛ کمی بعد دوباره تلاش کنید.',
  server: 'سرور جواب نمی‌دهد؛ کمی بعد دوباره تلاش کنید.',
  'not-ready': 'سرور جواب نمی‌دهد؛ کمی بعد دوباره تلاش کنید.',
  invalid: 'نام کاربری یا رمز عبور اشتباه است.',
  locked: 'چند بار رمز اشتباه وارد شده است؛ حدود ۱۵ دقیقه بعد دوباره تلاش کنید.',
  'must-change': 'سرور اصلی موقتاً قطع است و رمز اولیهٔ شما هنوز عوض نشده؛ بعد از وصل شدن سرور وارد شوید.',
  forbidden: 'این بخش فقط برای حسابدار است.',
};

async function call(path: string, body?: Record<string, unknown>): Promise<StandbyResult<Record<string, unknown>>> {
  try {
    const res = await timeoutFetch(
      `${STANDBY_URL}${path}`,
      body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { method: 'GET' },
      WAIT_MS,
    );
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok) return { ok: true, value: json };
    return { ok: false, error: KNOWN.includes(json?.error) ? (json.error as StandbyError) : 'server' };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export interface StandbyCredential {
  username: string;
  hash: string;
}

/** نام کاربری و هش رمز؛ درستیِ رمز را اولین درخواست بعدی مشخص می‌کند */
export async function standbyCredential(username: string, password: string): Promise<StandbyResult<StandbyCredential>> {
  const got = await call('/salt', { username });
  if (!got.ok) return got;
  try {
    return { ok: true, value: { username, hash: await bcrypt.hash(password, String(got.value.salt)) } };
  } catch {
    return { ok: false, error: 'server' };
  }
}

export interface StandbySnapshot {
  role: string;
  revision: number;
  /** آخرین باری که سرور یدک با سرور اصلی یکی بوده (میلی‌ثانیه) */
  checkedAt: number;
  data: unknown;
}

export async function standbyLogin(username: string, password: string): Promise<StandbyResult<StandbySnapshot>> {
  const cred = await standbyCredential(username, password);
  if (!cred.ok) return cred;
  const got = await call('/login', { ...cred.value });
  if (!got.ok) return got;
  const { role, revision, checkedAt, data } = got.value;
  return { ok: true, value: { role: String(role), revision: Number(revision) || 0, checkedAt: Number(checkedAt) || 0, data } };
}

export interface StandbyHealth {
  checkedAt: number | null;
  backups: number;
  lastBackup: string | null;
}

export async function standbyHealth(): Promise<StandbyHealth | null> {
  const got = await call('/health');
  if (!got.ok) return null;
  return {
    checkedAt: Number(got.value.checkedAt) || null,
    backups: Number(got.value.backups) || 0,
    lastBackup: typeof got.value.lastBackup === 'string' ? got.value.lastBackup : null,
  };
}

export interface StandbyBackupRow {
  day: string;
  revision: number;
  at: number;
  size: number;
}

export async function standbyBackups(cred: StandbyCredential): Promise<StandbyResult<StandbyBackupRow[]>> {
  const got = await call('/backups', { ...cred });
  return got.ok ? { ok: true, value: (got.value.rows as StandbyBackupRow[]) ?? [] } : got;
}

/** متن فایل پشتیبان یک روز — همان قالبی که «بازیابی از فایل» می‌خواند */
export async function standbyBackup(cred: StandbyCredential, day: string): Promise<StandbyResult<string>> {
  const got = await call('/backup', { ...cred, day });
  return got.ok ? { ok: true, value: String(got.value.backup) } : got;
}

/** آیا سرور اصلی دوباره جواب می‌دهد؟ */
export async function primaryAlive(url: string): Promise<boolean> {
  try {
    const res = await timeoutFetch(`${baseUrl(url)}/auth/v1/health`, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, cache: 'no-store' }, 8000);
    return res.ok;
  } catch {
    return false;
  }
}

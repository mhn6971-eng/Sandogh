/**
 * ورود با حساب‌های Supabase (فقط وقتی FEATURES.SUPABASE_AUTH روشن است).
 * کلید publishable عمومی و بی‌خطر است؛ رمز و نشست کاربر هرگز در کد نیست.
 * نشست (access/refresh token) فقط روی دستگاه کاربر ذخیره می‌شود.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { timeoutFetch } from '@/shared/utils/timeout-fetch';

export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_HaMAch91GoIvHa7q4hHO8A_34e92a0R';
const MEMBER_EMAIL_DOMAIN = 'members.shabzendeh.invalid';
const SESSION_KEY = 'sandogh-shab:sb-session:v1';

export interface SbSession {
  accessToken: string;
  refreshToken: string;
  /** زمان انقضای access token (میلی‌ثانیه) */
  expiresAt: number;
}

export type SbResult<T> = { ok: true; value: T } | { ok: false; error: 'invalid' | 'network' | 'server' | 'limited' };

export function baseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/** ایمیل داخلیِ حساب (کاربر آن را نمی‌بیند؛ نام کاربری بدون حساسیت به حروف است). */
export function authEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${MEMBER_EMAIL_DOMAIN}`;
}

async function tokenRequest(url: string, grant: 'password' | 'refresh_token', body: Record<string, string>): Promise<SbResult<SbSession>> {
  try {
    const res = await timeoutFetch(
      `${baseUrl(url)}/auth/v1/token?grant_type=${grant}`,
      {
        method: 'POST',
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      15_000,
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.access_token || !json?.refresh_token) {
      // فقط خطای خود سرور (۵xx) یعنی «سرور اصلی قطع است»؛ بقیه پاسخ معتبر سرورند
      if (res.ok || res.status >= 500) return { ok: false, error: 'server' };
      return { ok: false, error: res.status === 429 ? 'limited' : 'invalid' };
    }
    return {
      ok: true,
      value: {
        accessToken: String(json.access_token),
        refreshToken: String(json.refresh_token),
        expiresAt: Date.now() + Number(json.expires_in ?? 3600) * 1000,
      },
    };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export function passwordSignIn(url: string, username: string, password: string): Promise<SbResult<SbSession>> {
  return tokenRequest(url, 'password', { email: authEmail(username), password });
}

export function refreshSession(url: string, refreshToken: string): Promise<SbResult<SbSession>> {
  return tokenRequest(url, 'refresh_token', { refresh_token: refreshToken });
}

export async function saveSbSession(session: SbSession): Promise<void> {
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session)).catch(() => {});
}

export async function loadSbSession(): Promise<SbSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SbSession>;
    if (typeof parsed.accessToken !== 'string' || typeof parsed.refreshToken !== 'string') return null;
    return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken, expiresAt: Number(parsed.expiresAt) || 0 };
  } catch {
    return null;
  }
}

export async function clearSbSession(): Promise<void> {
  await AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
}

/** تغییر رمز کاربر جاری (تابع change-fund-password؛ حداقل ۶ کاراکتر). */
export async function changeOwnPassword(url: string, accessToken: string, newPassword: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${baseUrl(url)}/functions/v1/change-fund-password`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ newPassword }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) return { ok: false, error: String(json?.error ?? 'تغییر رمز انجام نشد.') };
    return { ok: true };
  } catch {
    return { ok: false, error: 'اینترنت قطع است؛ تغییر رمز انجام نشد.' };
  }
}

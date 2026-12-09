/**
 * پشتیبان خودکار گوگل‌درایو (فقط وب):
 * با «شناسهٔ کلاینت گوگل» (OAuth — یک‌بار وارد کردن در تنظیمات)، برنامه هر چرخهٔ
 * همگام‌سازی (هر ۵ دقیقه) آخرین نسخهٔ داده‌ها را به‌صورت «به‌روزرسانی یک فایل»
 * (sandogh-backup-latest.json) در پوشهٔ تعیین‌شده می‌گذارد؛ پس درایو شلوغ نمی‌شود.
 * از مجوز drive.file استفاده می‌شود؛ یعنی برنامه فقط به فایل‌های خودش دسترسی دارد.
 * نسخه‌های «تاریخ‌دار» جدا را خودِ مدیر (یا دستیار) در درایو نگه می‌دارد؛
 * بازیابی از درایو «دستی» است تا داده‌ای بدون اختیار بازنویسی نشود.
 */

import type { AppData } from '@/shared/domain/types';
import { isoToJalali, todayISO } from '@/shared/utils/jalali';
import { baleConfigured, baleSendOutcome, sendBaleDocument } from '@/shared/utils/bale';
import { toFaDigits } from '@/shared/utils/format';

export const BACKUP_FILE_NAME = 'sandogh-backup-latest.json';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

/** نام فایل پشتیبان با تاریخ (برای نسخه‌های جدا) */
export function datedBackupName(now = new Date()): string {
  return `sandogh-backup-${now.toISOString().slice(0, 10)}.json`;
}

/** نام نسخهٔ بایگانیِ ماهانهٔ شمسی (یک نسخه برای هر ماه) */
export function monthlyArchiveName(jy: number, jm: number): string {
  return `sandogh-backup-${jy}-${String(jm).padStart(2, '0')}.json`;
}

/** آیا برای این ماه شمسی هنوز نسخهٔ بایگانی در درایو نیست؟ */
export function needsMonthlyArchive(existingNames: string[], jy: number, jm: number): boolean {
  return !existingNames.includes(monthlyArchiveName(jy, jm));
}

/** جست‌وجوی فایل پشتیبان در پوشه (بدون شبکه — برای تست) */
export function buildFindQuery(folderId: string, name: string): string {
  const safe = name.replace(/'/g, "\\'");
  return `name='${safe}' and '${folderId}' in parents and trashed=false`;
}

export function buildBackupContent(data: AppData): string {
  return JSON.stringify({ kind: 'sandogh-backup', version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
}

/* ------------------------------ گوگل (OAuth) ------------------------------ */

declare global {
  var google: any;
}

function loadGis(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('web-only'));
      return;
    }
    if (globalThis.google?.accounts?.oauth2) {
      resolve(globalThis.google);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-gis]');
    const script =
      existing ??
      (() => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.dataset.gis = '1';
        document.head.appendChild(s);
        return s;
      })();
    script.addEventListener('load', () => resolve(globalThis.google), { once: true });
    script.addEventListener('error', () => reject(new Error('gis-load-failed')), { once: true });
  });
}

let cachedToken: { value: string; expiresAt: number } | null = null;

/** دریافت توکن دسترسی (پنجرهٔ گوگل فقط وقتی توکن قبلی منقضی شده) */
export async function requestDriveToken(clientId: string): Promise<string | null> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const g = await loadGis();
  return new Promise((resolve) => {
    try {
      const client = g.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: (resp: { access_token?: string; expires_in?: number }) => {
          const value = resp?.access_token ?? null;
          if (value) cachedToken = { value, expiresAt: Date.now() + (resp.expires_in ?? 3600) * 1000 };
          resolve(value);
        },
        error_callback: () => resolve(null),
      });
      client.requestAccessToken();
    } catch {
      resolve(null);
    }
  });
}

async function driveFetch(url: string, init: RequestInit, token: string): Promise<Response> {
  return fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
}

/**
 * اجرای پشتیبان‌گیری: اگر پیکربندی کامل باشد، فایل «آخرین نسخه» را در درایو
 * ایجاد یا به‌روزرسانی می‌کند. خروجی = پیام وضعیت برای نمایش.
 */
/** بک‌آپ در کانال بله — مستقل از درایو؛ برای جلوگیری از اسپام «روزی یک بار» (مگر force) */
export async function runBaleBackup(
  settings: AppData['settings'],
  data: AppData,
  opts?: { force?: boolean },
): Promise<{ ok: boolean; message: string } | null> {
  const target = { token: settings.baleBotToken ?? '', channelId: settings.baleBackupChannel ?? '' };
  if (!baleConfigured(target)) return null;
  const key = 'sandogh:bale-backup:last';
  const today = todayISO();
  if (!opts?.force) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem(key) === today) return null;
    } catch {
      /* حالت خصوصی مرورگر */
    }
  }
  const content = buildBackupContent(data);
  const j = isoToJalali(today);
  const filename = `sandogh-backup-${j.jy}-${String(j.jm).padStart(2, '0')}.json`;
  const result = await sendBaleDocument(target, {
    blob: new Blob([content], { type: 'application/json' }),
    filename,
    caption: `نسخهٔ پشتیبان صندوق — ${toFaDigits(`${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`)}`,
  });
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, today);
  } catch {
    /* ignore */
  }
  const outcome = baleSendOutcome(result);
  return { ok: result.ok, message: `${outcome.title} — ${outcome.message}` };
}

export async function runDriveBackup(settings: AppData['settings'], data: AppData): Promise<string> {
  const clientId = settings.driveClientId?.trim();
  const folderId = settings.driveFolderId?.trim();
  if (!clientId || !folderId) return 'پشتیبان درایو پیکربندی نشده است (تنظیمات ← گوگل‌درایو).';
  let token: string | null = null;
  try {
    token = await requestDriveToken(clientId);
  } catch {
    token = null;
  }
  if (!token) return 'ورود به گوگل انجام نشد؛ دوباره تلاش کنید.';

  const content = buildBackupContent(data);
  try {
    // آیا فایل قبلاً ساخته شده؟
    const q = encodeURIComponent(buildFindQuery(folderId, BACKUP_FILE_NAME));
    const listRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`, { method: 'GET' }, token);
    const listBody = listRes.ok ? ((await listRes.json()) as { files?: { id: string }[] }) : { files: [] };
    const existingId = listBody.files?.[0]?.id;

    if (existingId) {
      const res = await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: content,
      }, token);
      if (!res.ok) return `درایو: به‌روزرسانی ناموفق بود (${res.status}).`;
    } else {
      const created = await createDriveFile(token, folderId, BACKUP_FILE_NAME, content);
      if (!created) return 'درایو: بارگذاری ناموفق بود.';
    }

    // بایگانی ماهانهٔ تاریخ‌دار — فقط یک بار در هر ماه شمسی
    const jal = isoToJalali(todayISO());
    const allQuery = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const allRes = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${allQuery}&fields=files(name)&pageSize=1000`, { method: 'GET' }, token);
    const allBody = allRes.ok ? ((await allRes.json()) as { files?: { name: string }[] }) : { files: [] };
    const names = (allBody.files ?? []).map((f) => f.name);
    if (needsMonthlyArchive(names, jal.jy, jal.jm)) {
      const archiveName = monthlyArchiveName(jal.jy, jal.jm);
      const created = await createDriveFile(token, folderId, archiveName, content);
      return created
        ? `درایو: ${BACKUP_FILE_NAME} به‌روز + بایگانی ${archiveName} ساخته شد ✓`
        : `درایو: ${BACKUP_FILE_NAME} به‌روز شد ✓`;
    }
    return `درایو: ${BACKUP_FILE_NAME} به‌روز شد ✓`;
  } catch {
    return 'درایو: اتصال برقرار نشد (اینترنت یا مجوز).';
  }
}

/** ساخت فایل جدید (multipart) در پوشه */
async function createDriveFile(token: string, folderId: string, name: string, content: string): Promise<boolean> {
  const boundary = 'sandoghbackupboundary';
  const meta = { name, parents: [folderId], mimeType: 'application/json' };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
  const res = await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  }, token);
  return res.ok;
}

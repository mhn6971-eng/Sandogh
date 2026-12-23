/**
 * پشتیبان‌گیری و بازیابی داده‌ها (فایل JSON) — بدون نیاز به اینترنت.
 * خروجی: فایل «sandogh-backup-تاریخ.json» شامل همهٔ داده‌های صندوق.
 * بازیابی: انتخاب فایل پشتیبان → جایگزینی کامل داده‌ها (بعد از اعتبارسنجی).
 */

import { withStoredPaidCounts } from '@/shared/domain/calc';
import type { AppData } from '@/shared/domain/types';
import { sanitizeAppData } from '@/shared/domain/storage';

export interface BackupFile {
  app: 'sandogh';
  version: 1;
  exportedAt: string;
  data: AppData;
}

export function buildBackupJson(viewData: AppData): string {
  // دادهٔ خام: شمار اقساطِ به‌روزشده با وصول‌ها در پشتیبان نمی‌رود، وگرنه بعد از بازیابی دوباره شمرده می‌شود
  const data = withStoredPaidCounts(viewData);
  const file: BackupFile = {
    app: 'sandogh',
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
  return JSON.stringify(file);
}

export function backupFilename(): string {
  return `sandogh-backup-${new Date().toISOString().slice(0, 10)}.json`;
}

/** دانلود فایل پشتیبان (فقط وب) */
export function downloadBackup(json: string, filename: string): void {
  if (typeof document === 'undefined') throw new Error('دانلود فایل فقط در مرورگر ممکن است.');
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** انتخاب فایل پشتیبان از دستگاه (فقط وب) — متن فایل برمی‌گرداند یا null */
export function pickBackupFile(): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') return resolve(null);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    document.body.appendChild(input);
    const cleanup = () => input.remove();
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        cleanup();
        return resolve(null);
      }
      const reader = new FileReader();
      reader.onload = () => {
        cleanup();
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => {
        cleanup();
        resolve(null);
      };
      reader.readAsText(file);
    });
    // اگر کاربر انتخاب را لغو کند (در اکثر مرورگرها change صادر نمی‌شود)
    input.addEventListener('blur', () => setTimeout(cleanup, 1000), { once: true });
    input.click();
  });
}

/** اعتبارسنجی و تبدیل متن فایل پشتیبان به دادهٔ قابل استفاده */
export function parseBackup(text: string): { ok: true; data: AppData } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'فایل معتبر نیست (JSON خراب است).' };
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: 'فایل معتبر نیست.' };
  }
  const file = parsed as Partial<BackupFile>;
  if (file.app !== 'sandogh') {
    return { ok: false, error: 'این فایل پشتیبانِ صندوق نیست.' };
  }
  if (file.version !== 1) {
    return { ok: false, error: 'نسخهٔ فایل پشتیبان شناخته نشد.' };
  }
  const data = sanitizeAppData(file.data);
  if (!data) {
    return { ok: false, error: 'محتوای فایل پشتیبان ناقص است.' };
  }
  return { ok: true, data };
}

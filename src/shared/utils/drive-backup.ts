/**
 * پشتیبان خودکار گوگل‌درایو (فقط وب):
 * با «شناسهٔ کلاینت گوگل» (OAuth — یک‌بار وارد کردن در تنظیمات)، برنامه هر چرخهٔ
 * همگام‌سازی (هر ۵ دقیقه) آخرین نسخهٔ داده‌ها را به‌صورت «به‌روزرسانی یک فایل»
 * (sandogh-backup-latest.json) در پوشهٔ تعیین‌شده می‌گذارد؛ پس درایو شلوغ نمی‌شود.
 * از مجوز drive.file استفاده می‌شود؛ یعنی برنامه فقط به فایل‌های خودش دسترسی دارد.
 * نسخه‌های «تاریخ‌دار» جدا را خودِ مدیر (یا دستیار) در درایو نگه می‌دارد؛
 * بازیابی از درایو «دستی» است تا داده‌ای بدون اختیار بازنویسی نشود.
 */

import { withStoredPaidCounts } from '@/shared/domain/calc';
import type { AppData } from '@/shared/domain/types';
import { isoToJalali, todayISO } from '@/shared/utils/jalali';
import { baleConfigured, baleSendOutcome, sendBaleDocument } from '@/shared/utils/bale';
import { toFaDigits } from '@/shared/utils/format';

export const BACKUP_FILE_NAME = 'sandogh-backup-latest.json';
/** نام پوشهٔ اختصاصی صندوق در گوگل‌درایو (جدا از بقیهٔ فایل‌ها) */
export const BACKUP_FOLDER_NAME = 'صندوق شب زنده‌داران - پشتیبان';
const LAST_HASH_PREFIX = 'sandogh-shab:drive-last-hash:';

/** اثرانگشت ساده (FNV-1a) برای تشخیص تغییر داده — بدون ارسال مجدد اگر چیزی عوض نشده */
export function contentFingerprint(content: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16) + ':' + content.length;
}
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

/** بخش ثابت متن پشتیبان (بدون زمان خروجی) — برای تشخیص تغییر واقعی داده */
function exportableOnly(content: string): string {
  return content.replace(/"exportedAt": "[^"]*",?/, '');
}

export function buildBackupContent(data: AppData): string {
  return JSON.stringify({ kind: 'sandogh-backup', version: 1, exportedAt: new Date().toISOString(), data: withStoredPaidCounts(data) }, null, 2);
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

/** ساخت پوشهٔ اختصاصی صندوق در درایو (توسط خود برنامه — با مجوز drive.file قابل نوشتن است) */
export async function createBackupFolder(clientId: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  let token: string | null = null;
  try {
    token = await requestDriveToken(clientId.trim());
  } catch {
    token = null;
  }
  if (!token) return { ok: false, error: 'ورود به گوگل انجام نشد؛ دوباره تلاش کنید.' };
  try {
    const res = await driveFetch(
      'https://www.googleapis.com/drive/v3/files?fields=id',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: BACKUP_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
      },
      token,
    );
    if (!res.ok) return { ok: false, error: `ساخت پوشه ناموفق بود (${res.status}).` };
    const body = (await res.json()) as { id?: string };
    if (!body.id) return { ok: false, error: 'شناسهٔ پوشه دریافت نشد.' };
    return { ok: true, id: body.id };
  } catch {
    return { ok: false, error: 'اتصال به گوگل‌درایو برقرار نشد.' };
  }
}

export async function runDriveBackup(settings: AppData['settings'], data: AppData): Promise<string> {
  const clientId = settings.driveClientId?.trim();
  const folderId = settings.driveFolderId?.trim();
  if (!clientId || !folderId) return 'پشتیبان درایو پیکربندی نشده است (تنظیمات ← گوگل‌درایو).';
  // فقط وقتی داده عوض شده فایل ارسال می‌شود (هر ۵ دقیقه، ولی بدون ارسال تکراری)
  const content0 = buildBackupContent(data);
  const hashKey = LAST_HASH_PREFIX + folderId;
  const fingerprint = contentFingerprint(exportableOnly(content0));
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(hashKey) === fingerprint) {
      return 'درایو: تغییری نبود — چیزی ارسال نشد ✓';
    }
  } catch {
    /* حالت خصوصی مرورگر */
  }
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
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(hashKey, fingerprint);
    } catch {
      /* ignore */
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

/* ------------------------------ فیش‌ها به تفکیک عضو ------------------------------ */

const RECEIPTS_MAP_PREFIX = 'sandogh-shab:drive-receipts:';
/** حداکثر فایل فیش در هر چرخه (تا گوشی زیر بار نرود) */
export const RECEIPT_UPLOAD_BATCH = 10;

/** نام پوشهٔ هر عضو در درایو — کد و نام، مثلاً «N001 علی» */
export function receiptFolderName(code: string, fullName: string): string {
  return `${code.trim()} ${fullName.trim()}`.trim() || 'عضو';
}

/** نام فایل فیش: سال-ماه-شناسهٔ واریزی (لاتین تا مرتب بماند) */
export function receiptFileName(p: { year: number; month: number; id: string }, mime: string): string {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return `${p.year}-${String(p.month).padStart(2, '0')}-${p.id}.${ext}`;
}

/** تجزیهٔ dataURL عکس فیش به نوع و بایت‌ها */
export function parseDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!m) return null;
  const mime = m[1];
  if (m[2]) {
    const bin = atob(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  }
  return { mime, bytes: new TextEncoder().encode(decodeURIComponent(m[3])) };
}

/** بدنهٔ multipart/related برای بارگذاری فایل باینری در درایو */
export function buildMultipartBody(meta: Record<string, unknown>, mime: string, bytes: Uint8Array, boundary: string): Uint8Array {
  const enc = new TextEncoder();
  const head = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
      `--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
  );
  const tail = enc.encode(`\r\n--${boundary}--`);
  const out = new Uint8Array(head.length + bytes.length + tail.length);
  out.set(head, 0);
  out.set(bytes, head.length);
  out.set(tail, head.length + bytes.length);
  return out;
}

interface ReceiptDriveMap {
  folders: Record<string, string>; // memberId → شناسهٔ پوشهٔ عضو
  files: Record<string, string>; // paymentId → شناسهٔ فایل فیش
}

function loadReceiptMap(folderId: string): ReceiptDriveMap {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(RECEIPTS_MAP_PREFIX + folderId) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ReceiptDriveMap>;
      return { folders: parsed.folders ?? {}, files: parsed.files ?? {} };
    }
  } catch {
    /* ignore */
  }
  return { folders: {}, files: {} };
}

function saveReceiptMap(folderId: string, map: ReceiptDriveMap): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(RECEIPTS_MAP_PREFIX + folderId, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/** پوشهٔ عضو را پیدا یا می‌سازد */
async function ensureMemberFolder(token: string, parentId: string, name: string): Promise<string | null> {
  const safe = name.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name='${safe}' and '${parentId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const found = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=1`, { method: 'GET' }, token);
  if (found.ok) {
    const body = (await found.json()) as { files?: { id: string }[] };
    if (body.files?.[0]?.id) return body.files[0].id;
  }
  const created = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, parents: [parentId], mimeType: 'application/vnd.google-apps.folder' }),
    },
    token,
  );
  if (!created.ok) return null;
  const body = (await created.json()) as { id?: string };
  return body.id ?? null;
}

/**
 * فیش‌های واریزی را (که هنوز در درایو نیستند) در پوشهٔ جدا هر عضو می‌گذارد.
 * فقط حسابدار/مدیر باید صدا بزند (داده‌های همهٔ اعضا را دارد). خروجی = پیام وضعیت، یا null اگر کاری نبود.
 */
export async function uploadReceiptsToDrive(settings: AppData['settings'], data: AppData, batch = RECEIPT_UPLOAD_BATCH): Promise<string | null> {
  const clientId = settings.driveClientId?.trim();
  const folderId = settings.driveFolderId?.trim();
  if (!clientId || !folderId) return null;
  const map = loadReceiptMap(folderId);
  const pending = data.payments.filter((p) => p.receiptImage && !map.files[p.id] && data.members.some((m) => m.id === p.memberId));
  if (pending.length === 0) return null;

  let token: string | null = null;
  try {
    token = await requestDriveToken(clientId);
  } catch {
    token = null;
  }
  if (!token) return 'فیش‌ها: ورود به گوگل انجام نشد؛ بعداً دوباره تلاش می‌شود.';

  let uploaded = 0;
  let failed = 0;
  for (const p of pending.slice(0, batch)) {
    try {
      const parsed = parseDataUrl(p.receiptImage as string);
      const member = data.members.find((m) => m.id === p.memberId);
      if (!parsed || !member) {
        failed += 1;
        continue;
      }
      let memberFolder = map.folders[member.id];
      if (!memberFolder) {
        const id = await ensureMemberFolder(token, folderId, receiptFolderName(member.code, member.fullName));
        if (!id) {
          failed += 1;
          continue;
        }
        memberFolder = id;
        map.folders[member.id] = id;
        saveReceiptMap(folderId, map);
      }
      const boundary = 'sandoghreceiptboundary';
      const body = buildMultipartBody({ name: receiptFileName(p, parsed.mime), parents: [memberFolder] }, parsed.mime, parsed.bytes, boundary);
      const res = await driveFetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
        { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: new Blob([body as unknown as BlobPart]) },
        token,
      );
      if (!res.ok) {
        failed += 1;
        continue;
      }
      const created = (await res.json()) as { id?: string };
      if (created.id) {
        map.files[p.id] = created.id;
        saveReceiptMap(folderId, map);
        uploaded += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  const left = pending.length - uploaded;
  const parts = [`فیش‌ها: ${toFaDigits(uploaded)} فایل در پوشهٔ هر عضو ثبت شد`];
  if (failed > 0) parts.push(`${toFaDigits(failed)} ناموفق`);
  if (left > 0) parts.push(`${toFaDigits(left)} مانده برای دفعات بعد`);
  return parts.join(' — ') + ' ✓';
}

/**
 * پشتیبان رمزدار روی پوشهٔ انتخابی کاربر (مرورگرهای Chromium مثل Edge و Chrome روی ویندوز).
 * فایل‌ها با local-vault رمزنگاری می‌شوند؛ کد بازیابی برای هر فایل یک‌بار نمایش داده می‌شود.
 */

import { loadDeviceKey, loadFolderHandle, saveDeviceKey, saveFolderHandle } from '@/shared/domain/kv-store';
import { createDeviceKey, decryptWithDeviceKey, encryptWithDeviceKey } from '@/shared/utils/local-vault';

export function localFolderSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
};

export async function pickBackupFolder(): Promise<DirHandle | null> {
  try {
    const handle = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({
      mode: 'readwrite',
    });
    await saveFolderHandle(handle);
    return handle;
  } catch {
    return null;
  }
}

export async function currentBackupFolder(): Promise<DirHandle | null> {
  const h = (await loadFolderHandle()) as DirHandle | null;
  return h ?? null;
}

/** دسترسی نوشتن را بررسی/درخواست می‌کند (لازم بعد از راه‌اندازی مجدد مرورگر) */
export async function ensureWritable(handle: DirHandle): Promise<boolean> {
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return handle.requestPermission ? (await handle.requestPermission({ mode: 'readwrite' })) === 'granted' : false;
}

export function vaultFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `sandogh-vault_${stamp}.sandogh`;
}

export async function writeVaultFile(handle: DirHandle, name: string, text: string): Promise<void> {
  const file = await handle.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(text);
  await w.close();
}

/* ——— پشتیبان خودکار (هر ۵ دقیقه، وقتی برنامه باز است) ——— */

export const AUTO_BACKUP_FILE = 'sandogh-auto-latest.sandogh';
export const AUTO_BACKUP_INTERVAL_MS = 5 * 60 * 1000;
const AUTO_STATUS_KEY = 'sandogh-shab:local-auto-backup:v1';

export function readAutoStatus(): { at: number; ok: boolean } | null {
  try {
    const raw = localStorage.getItem(AUTO_STATUS_KEY);
    return raw ? (JSON.parse(raw) as { at: number; ok: boolean }) : null;
  } catch {
    return null;
  }
}

function writeAutoStatus(ok: boolean): void {
  try {
    localStorage.setItem(AUTO_STATUS_KEY, JSON.stringify({ at: Date.now(), ok }));
  } catch {
    // نادیده
  }
}

/** کلید دستگاه را می‌سازد (بار اول) یا برمی‌گرداند */
export async function getOrCreateDeviceKey(): Promise<CryptoKey> {
  const existing = (await loadDeviceKey()) as CryptoKey | null;
  if (existing) return existing;
  const key = await createDeviceKey();
  await saveDeviceKey(key);
  return key;
}

/** یک بار نوشتن پشتیبان خودکار؛ true اگر موفق بود */
export async function runAutoBackupOnce(plainJson: string): Promise<boolean> {
  try {
    const folder = await currentBackupFolder();
    if (!folder) return false;
    if (!(await ensureWritable(folder))) {
      writeAutoStatus(false);
      return false;
    }
    const key = await getOrCreateDeviceKey();
    const text = await encryptWithDeviceKey(plainJson, key);
    await writeVaultFile(folder, AUTO_BACKUP_FILE, text);
    writeAutoStatus(true);
    return true;
  } catch {
    writeAutoStatus(false);
    return false;
  }
}

/** خواندن پشتیبان خودکار از پوشه (برای بازیابی روی همین دستگاه) */
export async function readAutoBackup(): Promise<string | null> {
  const folder = await currentBackupFolder();
  if (!folder) return null;
  try {
    const file = await folder.getFileHandle(AUTO_BACKUP_FILE);
    const f = await file.getFile();
    const text = await f.text();
    const key = (await loadDeviceKey()) as CryptoKey | null;
    if (!key) return null;
    return decryptWithDeviceKey(text, key);
  } catch {
    return null;
  }
}

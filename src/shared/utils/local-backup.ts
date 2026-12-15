/**
 * پشتیبان رمزدار روی پوشهٔ انتخابی کاربر (مرورگرهای Chromium مثل Edge و Chrome روی ویندوز).
 * فایل‌ها با local-vault رمزنگاری می‌شوند؛ کد بازیابی برای هر فایل یک‌بار نمایش داده می‌شود.
 */

import { loadFolderHandle, saveFolderHandle } from '@/shared/domain/kv-store';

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

/**
 * پشتیبان خودکار روی سیستم (فقط حسابدار، وقتی برنامه باز است):
 * هر ۵ دقیقه، اگر پوشه انتخاب شده و داده‌ها تغییر کرده باشند، فایل رمزدار پشتیبان نوشته می‌شود.
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { buildBackupJson } from '@/shared/utils/backup';
import { AUTO_BACKUP_INTERVAL_MS, currentBackupFolder, runAutoBackupOnce } from '@/shared/utils/local-backup';

export function LocalAutoBackupRunner() {
  const { user } = useAuth();
  const { data } = useApp();
  const lastJsonRef = useRef<string | null>(null);
  const latestRef = useRef(data);
  useEffect(() => {
    latestRef.current = data;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || user?.role !== 'accountant' || user.standbyAt) return;
    const tick = async () => {
      const folder = await currentBackupFolder();
      if (!folder) return;
      const json = buildBackupJson(latestRef.current);
      if (json === lastJsonRef.current) return; // تغییری نبوده
      const ok = await runAutoBackupOnce(json);
      if (ok) lastJsonRef.current = json;
    };
    const first = setTimeout(() => void tick(), 15_000);
    const timer = setInterval(() => void tick(), AUTO_BACKUP_INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [user?.role, user?.standbyAt]);

  return null;
}

/**
 * پشتیبان رمزدار روی سیستم (فقط حسابدار): پوشه انتخاب، ساخت فایل رمزدار، بازیابی از فایل.
 */

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle, TextField } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { buildBackupJson } from '@/shared/utils/backup';
import { alertDialog } from '@/shared/utils/dialog';
import { decryptVault, encryptVault } from '@/shared/utils/local-vault';
import { currentBackupFolder, ensureWritable, localFolderSupported, pickBackupFolder, readAutoBackup, readAutoStatus, vaultFileName, writeVaultFile } from '@/shared/utils/local-backup';
import { Spacing } from '@/theme/theme';

export function LocalBackupCard() {
  const { data, restoreBackup } = useApp();
  const [folderName, setFolderName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void currentBackupFolder().then((h) => setFolderName(h?.name ?? null));
  }, []);

  if (Platform.OS !== 'web') return null;
  const supported = localFolderSupported();

  const chooseFolder = async () => {
    const h = await pickBackupFolder();
    if (h) setFolderName(h.name);
  };

  const backupNow = async () => {
    if (busy) return;
    if (password.length < 6) return alertDialog('رمز کوتاه', 'همان رمز ورود خود را (حداقل ۶ کاراکتر) وارد کنید.');
    if (password !== password2) return alertDialog('عدم تطابق', 'دو رمز یکسان نیستند.');
    const folder = await currentBackupFolder();
    if (!folder) return alertDialog('پوشه انتخاب نشده', 'ابتدا یک پوشهٔ پشتیبان انتخاب کنید.');
    setBusy(true);
    try {
      if (!(await ensureWritable(folder))) return alertDialog('دسترسی نوشتن', 'اجازهٔ نوشتن در پوشه داده نشد.');
      const { file, recoveryCode } = await encryptVault(buildBackupJson(data), password);
      const name = vaultFileName();
      await writeVaultFile(folder, name, file);
      setPassword('');
      setPassword2('');
      alertDialog(
        'پشتیبان ذخیره شد',
        `فایل: ${name}\n\nکد بازیابی (همین الان روی کاغذ بنویسید؛ دوباره نشان داده نمی‌شود):\n${recoveryCode}`,
      );
    } catch {
      alertDialog('خطا', 'ذخیرهٔ پشتیبان ممکن نشد.');
    } finally {
      setBusy(false);
    }
  };

  const autoText = () => {
    const st = readAutoStatus();
    if (!st) return 'پشتیبان خودکار: هنوز اجرا نشده (هر ۵ دقیقه، وقتی برنامه باز است).';
    const t = new Date(st.at).toLocaleTimeString('fa-IR');
    return st.ok ? `پشتیبان خودکار: آخرین بار ساعت ${t} ذخیره شد.` : `پشتیبان خودکار: آخرین تلاش (${t}) ناموفق بود.`;
  };

  const restoreAuto = async () => {
    const plain = await readAutoBackup();
    if (!plain) return alertDialog('پیدا نشد', 'پشتیبان خودکار قابل خواندن نیست (پوشه یا کلید این سیستم در دسترس نیست).');
    const r = restoreBackup(plain);
    if (!r.ok) return alertDialog('بازیابی ناموفق', r.error);
    alertDialog('بازیابی انجام شد', 'اطلاعات از پشتیبان خودکار برگردانده شد.');
  };

  const restoreFromFile = () => {
    if (!password) return alertDialog('رمز لازم است', 'رمز ورود یا کد بازیابی همان فایل را وارد کنید، سپس فایل را انتخاب کنید.');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.sandogh,application/json';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const text = await f.text();
      const plain = await decryptVault(text, password);
      if (plain === null) return alertDialog('رمز یا فایل نادرست', 'رمز ورود/کد بازیابی با این فایل مطابقت ندارد.');
      const r = restoreBackup(plain);
      if (!r.ok) return alertDialog('بازیابی ناموفق', r.error);
      setPassword('');
      setPassword2('');
      alertDialog('بازیابی انجام شد', 'اطلاعات از فایل پشتیبان برگردانده شد.');
    };
    input.click();
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>💾 پشتیبان رمزدار روی سیستم</SectionTitle>
      {!supported ? (
        <ThemedText type="small" themeColor="textSecondary">
          برای ذخیرهٔ خودکار در پوشه، از Edge یا Chrome روی ویندوز استفاده کنید.
        </ThemedText>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {folderName ? `پوشهٔ پشتیبان: ${folderName}` : 'هنوز پوشه‌ای انتخاب نشده است.'}
          </ThemedText>
          <AppButton label="📁 انتخاب پوشهٔ پشتیبان" variant="secondary" onPress={() => void chooseFolder()} />
          <TextField label="رمز ورود (برای رمزنگاری)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
          <TextField label="تکرار رمز" value={password2} onChangeText={setPassword2} secureTextEntry autoCapitalize="none" />
          <AppButton label={busy ? 'در حال ذخیره…' : '💾 ساخت پشتیبان رمزدار الان'} onPress={() => void backupNow()} disabled={busy} />
          <ThemedText type="small" themeColor="textSecondary">
            {autoText()}
          </ThemedText>
          <AppButton label="♻️ بازیابی از فایل پشتیبان" variant="ghost" onPress={restoreFromFile} />
          <AppButton label="♻️ بازیابی از پشتیبان خودکار (همین سیستم)" variant="ghost" onPress={restoreAuto} />
        </>
      )}
    </Card>
  );
}

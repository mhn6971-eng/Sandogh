/**
 * پشتیبان خودکار روزانه (فقط حسابدار): سرور هر روز خودش یک نسخه می‌گیرد؛ اینجا فقط دیده و دانلود می‌شود.
 */

import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle, TextField } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { downloadBackup } from '@/shared/utils/backup';
import { alertDialog } from '@/shared/utils/dialog';
import { toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort } from '@/shared/utils/jalali';
import {
  STANDBY_ERRORS,
  standbyBackup,
  standbyBackups,
  standbyCredential,
  standbyHealth,
  type StandbyBackupRow,
  type StandbyCredential,
  type StandbyHealth,
} from '@/shared/utils/standby';
import { Spacing } from '@/theme/theme';

const LATE_MS = 60 * 60 * 1000;

export function StandbyBackupCard() {
  const { user } = useAuth();
  const [health, setHealth] = useState<{ value: StandbyHealth | null; late: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [cred, setCred] = useState<StandbyCredential | null>(null);
  const [rows, setRows] = useState<StandbyBackupRow[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void standbyHealth().then((value) => {
      if (!cancelled) setHealth({ value, late: !value?.checkedAt || Date.now() - value.checkedAt > LATE_MS });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (Platform.OS !== 'web' || !user) return null;

  const show = async () => {
    if (busy || !password) return;
    setBusy(true);
    const c = await standbyCredential(user.username, password);
    const list = c.ok ? await standbyBackups(c.value) : c;
    setBusy(false);
    if (!c.ok || !list.ok) return alertDialog('نسخه‌ها باز نشد', STANDBY_ERRORS[list.ok ? 'server' : list.error]);
    setPassword('');
    setCred(c.value);
    setRows(list.value);
  };

  const download = async (day: string) => {
    if (busy || !cred) return;
    setBusy(true);
    const got = await standbyBackup(cred, day);
    setBusy(false);
    if (!got.ok) return alertDialog('دانلود نشد', STANDBY_ERRORS[got.error]);
    downloadBackup(got.value, `sandogh-backup-${day}.json`);
  };

  const status = !health
    ? 'در حال بررسی…'
    : !health.value
      ? '⚠ سرور پشتیبان جواب نداد.'
      : !health.value.lastBackup
        ? '⚠ هنوز نسخه‌ای گرفته نشده است.'
        : `${health.late ? '⚠ بیش از یک ساعت است نسخهٔ تازه نرسیده. ' : '✓ '}آخرین نسخه: ${formatJalaliShort(health.value.lastBackup)} (${toFaDigits(health.value.backups)} نسخه موجود است)`;

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>☁ پشتیبان خودکار روزانه</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        هر روز خودکار یک نسخه گرفته می‌شود، حتی وقتی برنامه بسته است. نسخهٔ ۳۰ روز اخیر و آخرین نسخهٔ هر ماه نگه داشته می‌شود.
      </ThemedText>
      <ThemedText type="small">{status}</ThemedText>
      {cred ? (
        <>
          {rows.map((r) => (
            <View key={r.day} style={styles.row}>
              <ThemedText type="small" style={{ flex: 1 }}>
                {formatJalaliShort(r.day)} ({toFaDigits(Math.ceil(r.size / 1024))} کیلوبایت)
              </ThemedText>
              <AppButton label="⬇ دانلود" variant="ghost" disabled={busy} onPress={() => void download(r.day)} />
            </View>
          ))}
          <ThemedText type="small" themeColor="textSecondary">
            {user.standbyAt
              ? 'سرور اصلی قطع است؛ نسخه را دانلود کنید و بازیابی را بعد از وصل شدن انجام دهید.'
              : 'برای برگرداندن یک نسخه: دانلود کنید و بعد «بازیابی از فایل» را در کارت پایین بزنید.'}
          </ThemedText>
        </>
      ) : (
        <>
          <TextField label="رمز ورود شما" value={password} onChangeText={setPassword} secureTextEntry />
          <AppButton label={busy ? 'در حال بررسی…' : 'دیدن نسخه‌ها'} variant="secondary" disabled={busy || !password} onPress={() => void show()} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});

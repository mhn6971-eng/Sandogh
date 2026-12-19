/**
 * «تراکنش صندوق» — فقط حسابدار.
 * فهرست تغییرهای مبلغی (واریزی، فیش قسط، هزینه، وام، مانده در حساب) با تاریخ شمسی و ساعت تهران.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { activityLines, type ActivityRow } from '@/shared/domain/fund-activity';
import { getSyncAccess, useApp } from '@/shared/domain/store';
import { cloudHistoryV2 } from '@/shared/utils/cloud';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function FundActivityScreen() {
  const { user } = useAuth();
  const { data } = useApp();
  const theme = useTheme();
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    const token = await getSyncAccess();
    const url = data.settings.cloudUrl;
    setLoading(true);
    setError(null);
    if (!token || !url) {
      setLoading(false);
      setError('نشست منقضی شده؛ دوباره وارد شوید.');
      return;
    }
    const res = await cloudHistoryV2(url, token);
    setLoading(false);
    if (res.ok) setRows(res.rows as unknown as ActivityRow[]);
    else setError(res.error === 'forbidden' ? 'فقط حسابدار به این بخش دسترسی دارد.' : 'دریافت تراکنش‌ها انجام نشد.');
  }, [data.settings.cloudUrl]);

  const loadedOnce = useRef(false);
  useEffect(() => {
    if (user?.role !== 'accountant' || loadedOnce.current) return;
    loadedOnce.current = true;
    void load();
  }, [user?.role, load]);

  if (user?.role !== 'accountant') {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <EmptyState title="دسترسی ندارید" message="این بخش فقط برای حسابدار است." />
      </SafeAreaView>
    );
  }

  const lines = rows ? activityLines(rows) : null;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تراکنش صندوق" subtitle="هر تغییر مبلغی، با تاریخ و ساعت" />
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <AppButton label={loading ? 'در حال دریافت…' : '🔄 به‌روزرسانی'} variant="secondary" onPress={() => void load()} />
          <AppButton label="بازگشت" variant="ghost" onPress={() => router.back()} />
        </View>

        {error ? (
          <Card>
            <ThemedText type="small" style={{ color: theme.primary }}>{error}</ThemedText>
          </Card>
        ) : null}

        {lines && lines.length === 0 ? (
          <EmptyState title="تراکنشی نیست" message="هنوز تغییر مبلغی ثبت نشده است." />
        ) : null}

        {lines?.map((line) => (
          <Card key={line.id} style={{ gap: 4 }}>
            <ThemedText type="small" themeColor="textSecondary">
              {line.when}
            </ThemedText>
            <ThemedText type="smallBold">{line.text}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              ثبت‌کننده: {line.actor}
            </ThemedText>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
});

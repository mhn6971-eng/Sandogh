/**
 * «از قلم افتادگی یا اشتباهات» — فقط حسابدار و مدیر.
 * فهرست بررسی‌های خودکار داده‌ها، ماه‌به‌ماه؛ هر مورد صفحهٔ اصلاح خودش را دارد.
 * این صفحه چیزی را تغییر نمی‌دهد؛ فقط نشان می‌دهد اشتباه احتمالی کجاست.
 */

import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField, type SelectOption } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Pill, SectionTitle } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import {
  MISTAKE_CATEGORY_LABELS,
  MISTAKE_SEVERITY_LABELS,
  countBySeverity,
  findMistakes,
  type MistakeCategory,
  type MistakeItem,
  type MistakeSeverity,
} from '@/shared/domain/mistakes';
import { useApp } from '@/shared/domain/store';
import { useToday } from '@/shared/utils/clock';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const SEVERITY_TONE: Record<MistakeSeverity, 'danger' | 'warning' | 'neutral'> = {
  error: 'danger',
  warning: 'warning',
  info: 'neutral',
};

const monthKey = (it: MistakeItem) => (it.year === null || it.month === null ? 'none' : `${it.year}-${it.month}`);

function monthTitle(key: string): string {
  if (key === 'none') return 'بدون ماه (تاریخ ثبت نشده)';
  const [y, m] = key.split('-').map(Number);
  return `${JALALI_MONTHS[m - 1]} ${toFaDigits(y)}`;
}

export default function MistakesScreen() {
  const { data } = useApp();
  const { user } = useAuth();
  const theme = useTheme();
  const todayStr = useToday();
  const [category, setCategory] = useState<'all' | MistakeCategory>('all');
  const [month, setMonth] = useState<string>('all');
  const [severity, setSeverity] = useState<'all' | MistakeSeverity>('all');

  const all = useMemo(() => findMistakes(data, todayStr), [data, todayStr]);
  const counts = useMemo(() => countBySeverity(all), [all]);

  const monthOptions: SelectOption[] = useMemo(() => {
    const keys = Array.from(new Set(all.map(monthKey)));
    keys.sort((a, b) => {
      if (a === 'none') return 1;
      if (b === 'none') return -1;
      const [ay, am] = a.split('-').map(Number);
      const [by, bm] = b.split('-').map(Number);
      return by * 12 + bm - (ay * 12 + am);
    });
    return [{ key: 'all', label: 'همهٔ ماه‌ها' }, ...keys.map((k) => ({ key: k, label: monthTitle(k) }))];
  }, [all]);

  const filtered = useMemo(
    () =>
      all.filter(
        (it) =>
          (category === 'all' || it.category === category) &&
          (month === 'all' || monthKey(it) === month) &&
          (severity === 'all' || it.severity === severity),
      ),
    [all, category, month, severity],
  );

  const groups = useMemo(() => {
    const map = new Map<string, MistakeItem[]>();
    for (const it of filtered) map.set(monthKey(it), [...(map.get(monthKey(it)) ?? []), it]);
    return Array.from(map.entries());
  }, [filtered]);

  if (user?.role === 'member') {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <EmptyState title="دسترسی ندارید" message="این بخش فقط برای حسابدار و مدیر است." />
      </SafeAreaView>
    );
  }

  const chip = (label: string, active: boolean, onPress: () => void) => (
    <AppButton key={label} label={active ? `✓ ${label}` : label} variant={active ? 'primary' : 'ghost'} onPress={onPress} />
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="از قلم افتادگی یا اشتباهات" subtitle="بررسی خودکار جمع و تفریق‌ها — هر ماه یک‌جا، با صفحهٔ اصلاح" />
        <View style={styles.row}>
          <AppButton label="بازگشت" variant="ghost" onPress={() => router.back()} />
        </View>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>خلاصه</SectionTitle>
          <View style={styles.row}>
            <Pill label={`${MISTAKE_SEVERITY_LABELS.error}: ${toFaDigits(counts.error)}`} tone="danger" />
            <Pill label={`${MISTAKE_SEVERITY_LABELS.warning}: ${toFaDigits(counts.warning)}`} tone="warning" />
            <Pill label={`${MISTAKE_SEVERITY_LABELS.info}: ${toFaDigits(counts.info)}`} tone="neutral" />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            این موارد احتمال اشتباه‌اند و قطعی نیستند؛ شاید واریز واقعاً نرسیده باشد. «خطا» یعنی داده ناسازگار یا جاافتاده است؛ «هشدار» یعنی باید بررسی شود. این بخش فقط می‌خواند و چیزی را تغییر نمی‌دهد.
          </ThemedText>
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>فیلتر</SectionTitle>
          <SelectField label="ماه" value={month} options={monthOptions} onSelect={setMonth} />
          <ThemedText type="small" themeColor="textSecondary">دسته</ThemedText>
          <View style={styles.row}>
            {chip('همه', category === 'all', () => setCategory('all'))}
            {(Object.keys(MISTAKE_CATEGORY_LABELS) as MistakeCategory[]).map((c) =>
              chip(MISTAKE_CATEGORY_LABELS[c], category === c, () => setCategory(c)),
            )}
          </View>
          <ThemedText type="small" themeColor="textSecondary">شدت</ThemedText>
          <View style={styles.row}>
            {chip('همه', severity === 'all', () => setSeverity('all'))}
            {(Object.keys(MISTAKE_SEVERITY_LABELS) as MistakeSeverity[]).map((s) =>
              chip(MISTAKE_SEVERITY_LABELS[s], severity === s, () => setSeverity(s)),
            )}
          </View>
        </Card>

        {filtered.length === 0 ? (
          <EmptyState title="موردی پیدا نشد" message={all.length === 0 ? 'هیچ اشتباه یا جاافتادگی‌ای در داده‌ها دیده نشد.' : 'با این فیلتر موردی نیست.'} />
        ) : null}

        {groups.map(([key, list]) => (
          <Card key={key} style={{ gap: Spacing.two }}>
            <SectionTitle right={<ThemedText type="small" themeColor="textSecondary">{toFaDigits(list.length)} مورد</ThemedText>}>
              {monthTitle(key)}
            </SectionTitle>
            {list.map((it) => (
              <View key={it.id} style={[styles.item, { borderColor: theme.backgroundSelected }]}>
                <View style={styles.row}>
                  <Pill label={MISTAKE_SEVERITY_LABELS[it.severity]} tone={SEVERITY_TONE[it.severity]} />
                  <Pill label={MISTAKE_CATEGORY_LABELS[it.category]} tone="neutral" />
                </View>
                <ThemedText type="smallBold">{it.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">{it.detail}</ThemedText>
                {it.amount !== null ? (
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>{formatRial(it.amount)}</ThemedText>
                ) : null}
                <AppButton label="باز کردن صفحهٔ اصلاح" variant="ghost" onPress={() => router.push(it.route)} />
              </View>
            ))}
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  item: { borderWidth: 1, borderRadius: 8, padding: Spacing.two, gap: Spacing.one },
});

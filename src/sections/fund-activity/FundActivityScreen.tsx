/**
 * «تراکنش صندوق» — فقط حسابدار.
 * تراکنش‌های مبلغی از جدید به قدیم، گروه‌بندی بر اساس ماه و سال شمسی، با فیلتر واریز/برداشت/مانده.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { type ActivityRow, type FeedItem, type FeedKind, faSummary, feedItems } from '@/shared/domain/fund-activity';
import { fundPosition } from '@/shared/domain/calc';
import { getSyncAccess, useApp } from '@/shared/domain/store';
import { cloudHistoryV2 } from '@/shared/utils/cloud';
import { formatTomanHuman, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

type Filter = 'all' | 'deposit' | 'withdrawal' | 'balance';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'deposit', label: 'واریز' },
  { id: 'withdrawal', label: 'برداشت' },
  { id: 'balance', label: 'مانده حساب' },
];

const monthKey = (jy: number, jm: number) => `${jy}-${jm}`;
const monthName = (jy: number, jm: number) => `${JALALI_MONTHS[jm - 1] ?? ''} ${toFaDigits(jy)}`;
const rial = (n: number) => `${faSummary(String(Math.round(Math.abs(n))))} ریال`;
/** مبلغ ریالی و زیر آن معادل تومانی */
const amountLines = (n: number) => [rial(n), formatTomanHuman(Math.abs(n))];
const money = (n: number) => rial(n);
const UNKNOWN = '***';

export default function FundActivityScreen() {
  const { user } = useAuth();
  const { data } = useApp();
  const theme = useTheme();
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [month, setMonth] = useState<string>('all');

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

  const items: FeedItem[] = useMemo(() => (rows ? feedItems(rows) : []), [rows]);

  // ماه‌های موجود (جدیدترین اول) برای انتخاب
  const months = useMemo(() => {
    const seen = new Map<string, { key: string; jy: number; jm: number }>();
    for (const it of items) {
      const key = monthKey(it.jy, it.jm);
      if (!seen.has(key)) seen.set(key, { key, jy: it.jy, jm: it.jm });
    }
    return [...seen.values()];
  }, [items]);

  const visible = useMemo(
    () =>
      items.filter(
        (it) =>
          (filter === 'all' || it.kind === filter) && (month === 'all' || monthKey(it.jy, it.jm) === month),
      ),
    [items, filter, month],
  );

  // گروه‌بندی بر اساس ماه (ترتیب جدید به قدیم حفظ می‌شود)
  const groups = useMemo(() => {
    const out: { key: string; jy: number; jm: number; items: FeedItem[] }[] = [];
    for (const it of visible) {
      const key = monthKey(it.jy, it.jm);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(it);
      else out.push({ key, jy: it.jy, jm: it.jm, items: [it] });
    }
    return out;
  }, [visible]);

  if (user?.role !== 'accountant') {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <EmptyState title="دسترسی ندارید" message="این بخش فقط برای حسابدار است." />
      </SafeAreaView>
    );
  }

  const colorOf = (kind: FeedKind) => (kind === 'deposit' ? theme.success : kind === 'withdrawal' ? theme.danger : theme.textSecondary);

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تراکنش صندوق" subtitle="هر تغییر مبلغی، با تاریخ و ساعت" />
        <View style={styles.row}>
          <AppButton label={loading ? 'در حال دریافت…' : '🔄 به‌روزرسانی'} variant="secondary" onPress={() => void load()} />
          <AppButton label="بازگشت" variant="ghost" onPress={() => router.back()} />
        </View>

        {error ? (
          <Card>
            <ThemedText type="small" style={{ color: theme.primary }}>{error}</ThemedText>
          </Card>
        ) : null}

        <Card style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">نوع تراکنش</ThemedText>
          <View style={styles.chips}>
            {FILTERS.map((f) => (
              <AppButton
                key={f.id}
                label={f.label}
                variant={filter === f.id ? 'primary' : 'ghost'}
                onPress={() => setFilter(f.id)}
              />
            ))}
          </View>
          <ThemedText type="smallBold">ماه</ThemedText>
          <View style={styles.chips}>
            <AppButton label="همه ماه‌ها" variant={month === 'all' ? 'primary' : 'ghost'} onPress={() => setMonth('all')} />
            {months.map((m) => (
              <AppButton
                key={m.key}
                label={monthName(m.jy, m.jm)}
                variant={month === m.key ? 'primary' : 'ghost'}
                onPress={() => setMonth(m.key)}
              />
            ))}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            موجودی فعلی حساب صندوق: {money(fundPosition(data).cash)}
          </ThemedText>
        </Card>

        {rows && visible.length === 0 ? (
          <EmptyState title="تراکنشی نیست" message="برای این فیلتر تراکنشی ثبت نشده است." />
        ) : null}

        {groups.map((g) => {
          const deposits = g.items.filter((i) => i.kind === 'deposit').reduce((s, i) => s + (i.signedAmount ?? 0), 0);
          const withdrawals = g.items.filter((i) => i.kind === 'withdrawal').reduce((s, i) => s + Math.abs(i.signedAmount ?? 0), 0);
          return (
            <View key={g.key} style={{ gap: Spacing.two }}>
              <Card style={{ gap: 2 }}>
                <ThemedText type="smallBold">
                  {monthName(g.jy, g.jm)} — {toFaDigits(g.items.length)} تراکنش
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  جمع واریز: {money(deposits)} · جمع برداشت: {money(withdrawals)}
                </ThemedText>
              </Card>
              {g.items.map((it) => {
                const sign = it.signedAmount === null || it.signedAmount === 0 ? '' : it.signedAmount > 0 ? '+' : '−';
                const hasLoan = it.kind !== 'balance' && (it.loanId !== null || it.title.includes('فیش قسط') || it.title.includes('وام'));
                return (
                  <Card key={it.id} style={{ gap: 4 }}>
                    <ThemedText type="smallBold">{it.when}</ThemedText>
                    <ThemedText type="smallBold" style={{ color: colorOf(it.kind) }}>
                      {it.typeLabel}
                    </ThemedText>
                    <ThemedText type="smallBold">{it.title}</ThemedText>
                    {hasLoan ? (
                      <ThemedText type="smallBold">
                        {`شماره ${it.loanId ? toFaDigits(it.loanId) : UNKNOWN} - ${it.borrower ?? UNKNOWN}`}
                      </ThemedText>
                    ) : null}
                    {it.signedAmount !== null ? (
                      amountLines(it.signedAmount).map((line, i) => (
                        <ThemedText key={i} type="smallBold" style={{ color: colorOf(it.kind) }}>
                          {i === 0 ? `${sign} ${line}` : line}
                        </ThemedText>
                      ))
                    ) : (
                      <ThemedText type="smallBold">{UNKNOWN}</ThemedText>
                    )}
                    <ThemedText type="smallBold">
                      {`موجودی حساب صندوق: ${it.accountAfter === null ? 'ثبت نشده' : rial(it.accountAfter)}`}
                    </ThemedText>
                    {it.accountAfter !== null ? (
                      <ThemedText type="smallBold">{formatTomanHuman(it.accountAfter)}</ThemedText>
                    ) : null}
                    {it.loanId ? (
                      <AppButton
                        label="رفتن به حساب مربوطه"
                        variant="ghost"
                        onPress={() => router.push(`/loans?loan=${encodeURIComponent(it.loanId as string)}`)}
                      />
                    ) : null}
                    <ThemedText type="smallBold">{`ثبت‌کننده: ${it.actor || UNKNOWN} · ${it.op || UNKNOWN}`}</ThemedText>
                  </Card>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six },
  row: { flexDirection: 'row', gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});

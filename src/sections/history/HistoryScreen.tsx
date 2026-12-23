/**
 * «تاریخچه» — فقط حسابدار.
 * فهرست آخرین تغییرات ثبت‌شده در برنامه (عضو، مدیر، حسابدار): چه کسی، چه زمانی، چه کاری.
 * مقدار تنظیمات و اطلاعات حساب‌ها در گزارش نمی‌آید؛ فقط نام فیلدهای تغییرکرده.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState } from '@/shared/components/ui';
import { ROLE_LABELS, useAuth } from '@/shared/domain/auth';
import { getSyncAccess, useApp } from '@/shared/domain/store';
import { type AuditRowView, cloudHistoryV2 } from '@/shared/utils/cloud';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const OP_LABELS: Record<string, string> = {
  INSERT: 'ثبت جدید',
  UPDATE: 'ویرایش',
  DELETE: 'حذف',
  LOGIN: 'ورود به برنامه',
};

const TABLE_LABELS: Record<string, string> = {
  'fund_state.members': 'اعضا',
  'fund_state.payments': 'واریزی‌ها',
  'fund_state.loans': 'وام‌ها',
  'fund_state.installmentReceipts': 'فیش قسط',
  'fund_state.expenses': 'هزینه‌ها',
  'fund_state.loanChecks': 'چک‌های وام',
  'fund_state.messages': 'پیام‌ها',
  'fund_state.loanRequests': 'درخواست وام',
  'fund_state.balanceReviews': 'بازبینی موجودی',
  'fund_state.settings': 'تنظیمات',
  'fund_state.session': 'ورود',
};

const ROLE_NAMES: Record<string, string> = {
  accountant: ROLE_LABELS.accountant,
  manager: ROLE_LABELS.manager,
  member: ROLE_LABELS.member,
};

/** نام فارسی تنظیمات و فیلدها برای نمایش «چه چیزی تغییر کرد» */
const SETTING_LABELS: Record<string, string> = {
  paymentReviewers: 'مسئول بررسی واریزها',
  announcedAccountBalance: 'ماندهٔ بانک در تاریخ مبنا',
  bankBaseDate: 'تاریخ مبنای ماندهٔ بانک',
  bankReconciled: 'تطبیق ماندهٔ بانک با صورت‌حساب',
  monthlyRateChanges: 'تقویم نرخ ماهانهٔ هر سهم',
  plannedExpenseNextMonth: 'هزینهٔ برنامه‌ای ماه بعد',
  monthlyRatePerShare: 'نرخ ماهانهٔ هر سهم',
  basePerShareUntilAban1405: 'پایهٔ هر سهم تا آبان',
  totalContractualProfit: 'سود کل قراردادها',
  profitMonths: 'تعداد ماه‌های تقسیم سود',
  latePenaltyRialPerMonth: 'جریمهٔ دیرکرد',
  defaultLoanProfitRate: 'درصد سود پیش‌فرض وام',
  defaultLoanProfitRateOther: 'درصد سود وام خارج از صندوق',
  fundName: 'نام صندوق',
  statuteArticles: 'متن اساسنامه',
  lockedMonths: 'ماه‌های قفل‌شده',
  autoDriveBackup: 'پشتیبان خودکار درایو',
  driveFolderId: 'پوشهٔ پشتیبان درایو',
  driveClientId: 'کلاینت پشتیبان درایو',
  baleBotToken: 'توکن ربات بله',
  baleChannelId: 'کانال بله',
  baleBackupChannel: 'کانال پشتیبان بله',
  cloudUrl: 'آدرس سرور',
  textSize: 'اندازهٔ متن',
};

const FIELD_LABELS: Record<string, string> = {
  amount: 'مبلغ',
  bankMatched: 'تطبیق با بانک',
  installmentNo: 'شمارهٔ قسط',
  disbursement: 'وضعیت پرداخت اصل وام',
  accountNumber: 'شماره حساب',
  cardNumber: 'شماره کارت',
  sheba: 'شماره شبا',
  review: 'وضعیت بررسی',
  reviewedAt: 'تاریخ بررسی',
  depositDate: 'تاریخ واریز',
  method: 'روش واریز',
  trackingNumber: 'شمارهٔ پیگیری',
  receiptImage: 'عکس فیش',
  notes: 'توضیحات',
  year: 'سال',
  month: 'ماه',
  principal: 'اصل وام',
  profit: 'سود وام',
  installments: 'تعداد اقساط',
  paidInstallments: 'اقساط پرداخت‌شده',
  status: 'وضعیت',
  closedAt: 'تاریخ تسویه',
  fullName: 'نام و نام خانوادگی',
  fatherName: 'نام پدر',
  phone: 'شماره تماس',
  nationalId: 'کد ملی',
  shares: 'تعداد سهم',
  joinedAt: 'تاریخ عضویت',
  disbursedAt: 'تاریخ واریز وام',
  date: 'تاریخ',
  title: 'عنوان',
  category: 'دسته',
  body: 'متن',
  reply: 'پاسخ',
};

const labelOf = (map: Record<string, string>, key: string) => map[key] ?? key;

function describe(row: AuditRowView): string {
  const nd = (row.new_data ?? {}) as { summary?: string; changed?: string[] };
  const od = (row.old_data ?? {}) as { summary?: string };
  const parts: string[] = [];
  if (nd.summary) parts.push(nd.summary);
  else if (od.summary) parts.push(od.summary);
  if (Array.isArray(nd.changed) && nd.changed.length > 0) {
    const map = row.entity_table === 'fund_state.settings' ? SETTING_LABELS : FIELD_LABELS;
    parts.push(`تغییر: ${nd.changed.map((k) => labelOf(map, k)).join('، ')}`);
  }
  return parts.join(' — ') || '—';
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('fa-IR');
}

export default function HistoryScreen() {
  const { user } = useAuth();
  const { data } = useApp();
  const theme = useTheme();
  const [rows, setRows] = useState<AuditRowView[] | null>(null);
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
    if (res.ok) setRows(res.rows);
    else setError(res.error === 'forbidden' ? 'فقط حسابدار به تاریخچه دسترسی دارد.' : 'دریافت تاریخچه انجام نشد.');
  }, [data.settings.cloudUrl]);

  // بارگذاری اولیه: یک بار برای حسابدار (دکمهٔ «به‌روزرسانی» برای دفعات بعد)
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

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تاریخچه" subtitle="چه کسی، چه زمانی، چه کاری — عضو، مدیر و حسابدار" />
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          <AppButton label={loading ? 'در حال دریافت…' : '🔄 به‌روزرسانی'} variant="secondary" onPress={() => void load()} />
          <AppButton label="بازگشت" variant="ghost" onPress={() => router.back()} />
        </View>

        {error ? (
          <Card>
            <ThemedText type="small" style={{ color: theme.primary }}>{error}</ThemedText>
          </Card>
        ) : null}

        {rows && rows.length === 0 ? (
          <EmptyState title="تاریخچه‌ای نیست" message="هنوز تغییری ثبت نشده است." />
        ) : null}

        {rows?.map((row) => (
          <Card key={row.id} style={{ gap: 4 }}>
            <ThemedText type="small" themeColor="textSecondary">
              {when(row.occurred_at)}
            </ThemedText>
            <ThemedText type="default" style={{ fontWeight: '700' }}>
              {row.actor_name ?? 'نامشخص'} ({ROLE_NAMES[row.actor_role ?? ''] ?? row.actor_role ?? '—'}) —{' '}
              {OP_LABELS[row.operation] ?? row.operation}
            </ThemedText>
            <ThemedText type="small">
              {TABLE_LABELS[row.entity_table] ?? row.entity_table}: {describe(row)}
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

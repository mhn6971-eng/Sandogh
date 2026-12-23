/**
 * «تنظیمات» — حسابدار: فایل اکسل بالای صفحه، بقیه در بخش‌های بسته. عضو و مدیر: پیوندهای شخصی.
 */

import { useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AppButton, Card, EmptyState, Money, Pill, SectionTitle, TextField } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { UpdateCard } from '@/shared/components/update-card';
import { ExcelImportCard } from '@/sections/settings/ExcelImportCard';
import { StandbyBackupCard } from '@/sections/settings/StandbyBackupCard';
import { LocalBackupCard } from '@/sections/settings/LocalBackupCard';
import { RateCalendarCard } from '@/sections/settings/RateCalendarCard';
import { ROLE_LABELS, useAuth } from '@/shared/domain/auth';
import { showOnboarding } from '@/shared/components/onboarding';
import { unreadMessageCount } from '@/shared/domain/unread';
import { resolveReviewTargets } from '@/shared/domain/reviewers';
import { fundLoanRemainingCount, fundLoanRemainingTotal, memberSettlement } from '@/shared/domain/calc';
import { SETTINGS } from '@/shared/domain/seed';
import { useApp } from '@/shared/domain/store';
import type { Member } from '@/shared/domain/types';
import { backupFilename, buildBackupJson, downloadBackup, parseBackup, pickBackupFile } from '@/shared/utils/backup';
import { baleConfigured, baleSendOutcome, sendBaleText } from '@/shared/utils/bale';
import { sendOverdueReport } from '@/shared/utils/overdue-send';
import { createBackupFolder, runBaleBackup } from '@/shared/utils/drive-backup';
import { overdueSendWindow } from '@/shared/domain/daily-report';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatRial, normalizeDigits, parseAmount, parsePositiveInt, toFaDigits } from '@/shared/utils/format';
import { isoToJalali, todayISO } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const { data, hydrated } = useApp();
  const theme = useTheme();
  const s = data.settings;

  // فرم‌ها مقدار آغازین را از داده می‌گیرند؛ پیش از بارگذاری ساخته نشوند (وگرنه «۰» نشان می‌دهند و ممکن است ذخیره شود)
  if (!hydrated) return null;

  const staff = user?.role !== 'member';
  const accountant = user?.role === 'accountant';
  /** با سرور یدک فقط مشاهده ممکن است؛ کارت‌های تغییر داده پنهان می‌شوند */
  const canEdit = accountant && !user?.standbyAt;
  const unread = unreadMessageCount(data, user);
  const askLogout = () =>
    confirmDialog('خروج', 'از حساب خود خارج می‌شوید؟', () => {
      logout();
      router.replace('/');
    });

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تنظیمات" subtitle={`${user?.username ?? ''} — ${ROLE_LABELS[user?.role ?? 'member']}`}>
          <SyncButton />
          <AppButton label="خروج" variant="ghost" onPress={askLogout} />
        </ScreenHeader>

        {canEdit ? <ExcelImportCard /> : null}

        <Card style={{ gap: Spacing.one }}>
          {staff ? <LinkRow label="اعضا" to="/home" /> : null}
          {staff ? <LinkRow label="هزینه‌ها" to="/expenses" /> : null}
          <LinkRow label={`${staff ? 'پیام‌های اعضا' : 'پیام‌ها'}${unread > 0 ? ` (${toFaDigits(unread)} خوانده‌نشده)` : ''}`} to="/messages" />
          {staff ? <LinkRow label="درخواست‌های وام" to="/loan-requests" /> : null}
          <LinkRow label="اعلان‌ها" to="/notifications" />
          <LinkRow label="پروفایل و تغییر رمز" to="/profile" />
          {user?.role !== 'manager' ? <LinkRow label="اساسنامه" to="/statute" /> : null}
          {accountant ? <LinkRow label="تاریخچهٔ تغییرات" to="/history" /> : null}
          <LinkRow label="راهنمای برنامه" onPress={showOnboarding} />
        </Card>

        {accountant ? (
          <Fold title="پشتیبان و بازیابی">
            <StandbyBackupCard />
            {canEdit ? <BackupCard /> : null}
            {canEdit ? <LocalBackupCard /> : null}
          </Fold>
        ) : null}

        {staff ? (
          <Fold title="گزارش‌های دیگر">
            <Card style={{ gap: Spacing.one }}>
              {accountant ? <LinkRow label="گردش صندوق" to="/fund-activity" /> : null}
              <LinkRow label="پول این ماه" to="/cash" />
              <LinkRow label="تفکیک وام‌ها" to="/loan-breakdown" />
              <LinkRow label="تفکیک واریزها" to="/payment-breakdown" />
              {accountant ? <LinkRow label="بررسی اشتباه‌ها" to="/mistakes" /> : null}
            </Card>
          </Fold>
        ) : null}

        {canEdit ? (
          <Fold title="تنظیمات پیشرفته">
            <RateCalendarCard />
            {/* key: با بارگذاری، همگام‌سازی یا درون‌ریزی، فرم مقدار تازه را بگیرد و مقدار قدیمی روی آن ذخیره نشود */}
            <FinancialValuesCard
              key={`f|${s.monthlyRatePerShare}|${s.basePerShareUntilAban1405}|${s.totalContractualProfit}|${s.plannedExpenseNextMonth}|${s.defaultLoanProfitRate}|${s.defaultLoanProfitRateOther}|${s.profitMonths}|${s.latePenaltyRialPerMonth}`}
            />
            <FundLoanCard />
            <MembersManager />
            <ReviewersCard />
            <BaleCard />
            <CloudCard />
            <DriveBackupCard />
          </Fold>
        ) : null}

        <Fold title="نمایش و بروزرسانی">
          <TextSizeCard />
          <UpdateCard />
        </Fold>
      </ScrollView>
    </SafeAreaView>
  );
}

/** بخش جمع‌شونده — تا باز نشود، ساخته نمی‌شود */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AppButton label={`${open ? '▾' : '◂'} ${title}`} variant="secondary" onPress={() => setOpen((v) => !v)} />
      {open ? children : null}
    </>
  );
}

function LinkRow({ label, to, onPress }: { label: string; to?: string; onPress?: () => void }) {
  return <AppButton label={label} variant="ghost" onPress={onPress ?? (() => router.push(to as never))} />;
}

/* ------------------------------------------ اندازهٔ متن (چشم‌های ضعیف) */

function TextSizeCard() {
  const { data, updateSettings } = useApp();
  const current = data.settings.textSize ?? 'normal';
  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>🔎 اندازهٔ متن</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        برای راحتی خواندن: «نرمال» یا «درشت‌تر» — بلافاصله روی کل برنامه اعمال می‌شود.
      </ThemedText>
      <View style={styles.row}>
        <AppButton
          label="نرمال"
          variant={current === 'normal' ? 'primary' : 'secondary'}
          style={{ flex: 1 }}
          onPress={() => updateSettings({ textSize: 'normal' })}
        />
        <AppButton
          label="🔎 درشت‌تر"
          variant={current === 'large' ? 'primary' : 'secondary'}
          style={{ flex: 1 }}
          onPress={() => updateSettings({ textSize: 'large' })}
        />
      </View>
    </Card>
  );
}

/* ------------------------------------------ همگام‌سازی ابری (آنلاین) */

function CloudCard() {
  const { data, setCloudSettings, syncData } = useApp();
  const [url, setUrl] = useState(data.settings.cloudUrl);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>☁ همگام‌سازی ابری (آنلاین)</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        با فعال‌سازی، داده‌های صندوق روی سرور ذخیره می‌شود و همهٔ دستگاه‌ها (اعضا، مدیرها) به‌روز می‌مانند. داده ابتدا روی
        همین دستگاه ذخیره می‌شود و سپس همگام می‌شود.
      </ThemedText>
      <TextField
        label="آدرس سرور (Supabase)"
        value={url}
        onChangeText={(t) => { setUrl(t); setSaved(false); }}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="پیش‌فرض صندوق — بدون نیاز به تغییر"
      />
      <View style={styles.row}>
        <AppButton
          label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ تنظیمات'}
          variant="primary"
          disabled={saved}
          onPress={() => {
            setCloudSettings({ url: url.trim() });
            setSaved(true);
          }}
          style={{ flex: 1 }}
        />
        <AppButton
          label={busy ? 'در حال همگام‌سازی…' : 'تست اتصال و همگام‌سازی'}
          variant="secondary"
          onPress={async () => {
            if (busy) return;
            setBusy(true);
            setCloudSettings({ url: url.trim() });
            const message = await syncData();
            setBusy(false);
            alertDialog('همگام‌سازی ابری', message);
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Card>
  );
}

/* ------------------------------------------ مسئولان بررسی واریزها */

function ReviewersCard() {
  const { data, updateSettings } = useApp();
  const configured = data.settings.paymentReviewers ?? { manager: '', accountant: '' };
  const targets = resolveReviewTargets(data);
  const managerOptions = data.accounts
    .filter((a) => a.role === 'manager')
    .map((a) => ({ key: a.username, label: a.username }));
  const accountantOptions = data.accounts
    .filter((a) => a.role === 'accountant')
    .map((a) => ({ key: a.username, label: a.username }));

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>👤 مسئول بررسی واریزها</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        این دو نفر هشدار «واریزهای در انتظار بررسی» را می‌بینند. اگر انتخاب نکنید، «نفر اول» هر نقش (بر اساس نام کاربری) مسئول است.
      </ThemedText>
      <SelectField
        label="مدیر مسئول"
        value={configured.manager || targets.manager || null}
        options={managerOptions}
        onSelect={(key) => updateSettings({ paymentReviewers: { ...configured, manager: key } })}
      />
      <SelectField
        label="حسابدار مسئول"
        value={configured.accountant || targets.accountant || null}
        options={accountantOptions}
        onSelect={(key) => updateSettings({ paymentReviewers: { ...configured, accountant: key } })}
      />
    </Card>
  );
}

/* ------------------------------------------ پشتیبان خودکار گوگل‌درایو */

function DriveBackupCard() {
  const { data, updateSettings } = useApp();
  const [clientId, setClientId] = useState(data.settings.driveClientId ?? '');
  const [folderId, setFolderId] = useState(data.settings.driveFolderId ?? '');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // ساخت پوشهٔ اختصاصی صندوق در درایو و ذخیرهٔ خودکار شناسه‌اش
  const makeFolder = async () => {
    if (!clientId.trim()) {
      setNote('ابتدا «شناسهٔ کلاینت گوگل» را وارد و ذخیره کنید.');
      return;
    }
    setBusy(true);
    setNote(null);
    const res = await createBackupFolder(clientId);
    setBusy(false);
    if (!res.ok) {
      setNote(res.error);
      return;
    }
    setFolderId(res.id);
    updateSettings({ driveClientId: clientId.trim(), driveFolderId: res.id });
    setSaved(true);
    setNote('پوشهٔ صندوق در گوگل‌درایو ساخته شد ✓ (فقط همین پوشه استفاده می‌شود)');
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>☁ پشتیبان خودکار گوگل‌درایو</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        با فعال‌سازی، هر ۵ دقیقه بررسی می‌شود و فقط وقتی داده تغییر کرده باشد، فایل «sandogh-backup-latest.json» داخل
        پوشهٔ مخصوص صندوق به‌روز می‌شود. برنامه پوشهٔ اختصاصی «صندوق شب زنده‌داران - پشتیبان» را خودش می‌سازد و
        به فایل‌های دیگر درایوتان دسترسی ندارد. «شناسهٔ کلاینت گوگل» را یک‌بار در Google Cloud Console می‌سازید.
      </ThemedText>
      <TextField
        label="شناسهٔ کلاینت گوگل (Client ID)"
        value={clientId}
        onChangeText={(t) => {
          setClientId(t);
          setSaved(false);
        }}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextField
        label="شناسهٔ پوشهٔ صندوق (خودکار پر می‌شود)"
        value={folderId}
        onChangeText={(t) => {
          setFolderId(t);
          setSaved(false);
        }}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <AppButton
        label={busy ? 'در حال ساختن…' : '📁 ساخت پوشهٔ صندوق در گوگل‌درایو'}
        variant="secondary"
        disabled={busy}
        onPress={makeFolder}
      />
      {note ? (
        <ThemedText type="small" themeColor="textSecondary">
          {note}
        </ThemedText>
      ) : null}
      <View style={styles.row}>
        <AppButton
          label={saved ? '✓ ذخیره شد' : 'ذخیره'}
          variant="primary"
          disabled={saved}
          style={{ flex: 1 }}
          onPress={() => {
            updateSettings({ driveClientId: clientId.trim(), driveFolderId: folderId.trim() });
            setSaved(true);
          }}
        />
        <AppButton
          label={data.settings.autoDriveBackup ? '✓ پشتیبان خودکار: روشن' : 'پشتیبان خودکار: خاموش'}
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => updateSettings({ autoDriveBackup: !data.settings.autoDriveBackup })}
        />
      </View>
    </Card>
  );
}

/* --------------------------------------------------- ۲) مقادیر مالی */

function FinancialValuesCard() {
  const { data, updateSettings } = useApp();
  const s = data.settings;
  const [rate, setRate] = useState(String(s.monthlyRatePerShare));
  const [base, setBase] = useState(String(s.basePerShareUntilAban1405));
  const [profit, setProfit] = useState(String(s.totalContractualProfit));
  const [planned, setPlanned] = useState(String(s.plannedExpenseNextMonth));
  const [pct, setPct] = useState(String(s.defaultLoanProfitRate));
  const [pctOther, setPctOther] = useState(String(s.defaultLoanProfitRateOther));
  const [profitMonthsText, setProfitMonthsText] = useState(String(s.profitMonths));
  const [penaltyText, setPenaltyText] = useState(String(s.latePenaltyRialPerMonth));
  const [saved, setSaved] = useState(false);

  // عدد ≥ صفر — صفر مجاز است (هزینهٔ برنامه‌ای یا جریمهٔ صفر نباید ذخیره را بلوکه کند)
  const parseValue = (v: string): number | null => {
    const cleaned = normalizeDigits(v).replace(/[^\d]/g, '');
    if (!/^\d+$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  };
  const save = () => {
    const monthlyRatePerShare = parseValue(rate);
    const basePerShareUntilAban1405 = parseValue(base);
    const totalContractualProfit = parseValue(profit);
    const plannedExpenseNextMonth = parseValue(planned);
    const defaultLoanProfitRate = parseValue(pct);
    const defaultLoanProfitRateOther = parseValue(pctOther);
    const profitMonths = parseValue(profitMonthsText);
    const latePenaltyRialPerMonth = parseValue(penaltyText);
    if (
      monthlyRatePerShare === null ||
      basePerShareUntilAban1405 === null ||
      totalContractualProfit === null ||
      plannedExpenseNextMonth === null ||
      defaultLoanProfitRate === null ||
      defaultLoanProfitRateOther === null ||
      profitMonths === null ||
      latePenaltyRialPerMonth === null ||
      profitMonths < 1
    ) {
      alertDialog('مقدار نامعتبر', 'همهٔ مقادیر باید عدد معتبر باشند (تعداد ماه‌های سود ≥ ۱).');
      return;
    }
    updateSettings({ monthlyRatePerShare, basePerShareUntilAban1405, totalContractualProfit, plannedExpenseNextMonth, defaultLoanProfitRate, defaultLoanProfitRateOther, profitMonths, latePenaltyRialPerMonth });
    setSaved(true);
    alertDialog('ذخیره شد ✓', 'مقادیر مالی ثبت شد.');
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>💲 مقادیر مالی</SectionTitle>
      <AmountField
        label="نرخ آغازین هر سهم از آذر ۱۴۰۵ (ریال)"
        value={rate}
        onChangeText={(t) => {
          setRate(t);
          setSaved(false);
        }}
        keyboardType="numeric"
      />
      <AmountField
        label="ماندهٔ پایهٔ هر سهم تا پایان آبان (ریال)"
        value={base}
        onChangeText={(t) => {
          setBase(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        hint="پیش‌فرض محاسبهٔ ماندهٔ پایهٔ عضوهای جدید"
      />
      <AmountField
        label="سود قراردادی کل صندوق (ریال)"
        value={profit}
        onChangeText={(t) => {
          setProfit(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        hint="سرانهٔ هر سهم از همین مبلغ حساب می‌شود"
      />
      <AmountField
        label="هزینهٔ برنامه‌ایِ ماه بعد (ریال)"
        value={planned}
        onChangeText={(t) => {
          setPlanned(t);
          setSaved(false);
        }}
        keyboardType="numeric"
      />
      <AmountField
        unit="percent"
        label="درصد پیش‌فرض سود وام"
        value={pct}
        onChangeText={(t) => {
          setPct(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        hint="هنگام ثبت وام جدید، سود از این درصد پیشنهاد می‌شود"
      />
      <AmountField
        unit="percent"
        label="درصد پیش‌فرض سود وام‌های بیرون از صندوق"
        value={pctOther}
        onChangeText={(t) => {
          setPctOther(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        hint="پیش‌فرض فرم وام — درصد هر وام جدا قابل انتخاب است"
      />
      <AmountField
        unit="count"
        label="تعداد ماه‌های تقسیم سود قراردادی"
        value={profitMonthsText}
        onChangeText={(t) => {
          setProfitMonthsText(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        hint="سود ماهانهٔ هر سهم = سود قراردادی ÷ این عدد (پیش‌فرض ۱۲)"
      />
      <AmountField
        label="جریمهٔ دیرکرد اقساط (ریال — به‌ازای هر ماه تأخیر هر قسط)"
        value={penaltyText}
        onChangeText={(t) => {
          setPenaltyText(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        hint="پیش‌فرض ۰ = بدون جریمه؛ مثلاً ۵٬۰۰۰٬۰۰۰ ریال به‌ازای هر ماه تأخیر"
      />
      <View style={styles.row}>
        <AppButton label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ مقادیر'} variant="primary" onPress={save} style={{ flex: 1 }} />
        <AppButton
          label="بازگردانی مقادیر اکسل"
          variant="ghost"
          onPress={() => {
            setRate(String(SETTINGS.monthlyRatePerShare));
            setBase(String(SETTINGS.basePerShareUntilAban1405));
            setProfit(String(SETTINGS.totalContractualProfit));
            setPlanned(String(SETTINGS.plannedExpenseNextMonth));
            setPct(String(SETTINGS.defaultLoanProfitRate));
            setPctOther(String(SETTINGS.defaultLoanProfitRateOther));
            setProfitMonthsText(String(SETTINGS.profitMonths));
            setPenaltyText(String(SETTINGS.latePenaltyRialPerMonth));
            setSaved(false);
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Card>
  );
}

/* --------------------------------------------------- ۲.۵) وام صندوق (بدهی خود صندوق) */

function FundLoanCard() {
  const { data, updateSettings } = useApp();
    const s = data.settings;
  const [monthlyText, setMonthlyText] = useState(String(s.fundLoanMonthlyInstallment));
  const [monthsText, setMonthsText] = useState(String(s.fundLoanMonths));
  const [paidText, setPaidText] = useState(String(s.fundLoanPaidMonths));
  const [startY, setStartY] = useState<number>(s.fundLoanStartYear);
  const [startM, setStartM] = useState<number>(s.fundLoanStartMonth);
  const [saved, setSaved] = useState(false);

  const remaining = fundLoanRemainingTotal(s);
  const remainingCount = fundLoanRemainingCount(s);

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>💳 وام صندوق (بدهی خود صندوق)</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        وامی که خود صندوق از بانک گرفته — قسط ماهانه‌اش به‌صورت خودکار در «هزینه‌های ماهانه» و پیش‌بینی ماه بعد کم می‌شود.
      </ThemedText>
      <AmountField
        label="قسط ماهانه (ریال)"
        value={monthlyText}
        onChangeText={(t) => {
          setMonthlyText(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        hint="۱۵ میلیون تومان = ۱۵۰٬۰۰۰٬۰۰۰ ریال"
      />
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <TextField
            label="تعداد اقساط (ماه)"
            value={monthsText}
            onChangeText={(t) => {
              setMonthsText(t);
              setSaved(false);
            }}
            keyboardType="numeric"
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="اقساط پرداخت‌شده تا امروز"
            value={paidText}
            onChangeText={(t) => {
              setPaidText(t);
              setSaved(false);
            }}
            keyboardType="numeric"
          />
        </View>
      </View>
      <MonthYearPicker
        year={startY}
        month={startM}
        onChange={(y, m) => {
          setStartY(y);
          setStartM(m);
          setSaved(false);
        }}
      />
      <ThemedText type="smallBold">
        باقیماندهٔ بدهی وام صندوق: <Money value={remaining} /> ({toFaDigits(remainingCount)} قسط)
      </ThemedText>
      <AppButton
        label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ وام صندوق'}
        variant="primary"
        onPress={() => {
          const monthly = parseAmount(monthlyText);
          const months = parsePositiveInt(monthsText);
          const paid = parsePositiveInt(paidText) ?? 0;
          if (monthly === null || monthly < 0) {
            alertDialog('مبلغ نامعتبر', 'قسط ماهانه را درست وارد کنید.');
            return;
          }
          if (months === null || months <= 0) {
            alertDialog('تعداد نامعتبر', 'تعداد اقساط را درست وارد کنید.');
            return;
          }
          if (paid > months) {
            alertDialog('تعداد نامعتبر', 'اقساط پرداخت‌شده نمی‌تواند بیشتر از تعداد اقساط باشد.');
            return;
          }
          updateSettings({
            fundLoanMonthlyInstallment: monthly,
            fundLoanMonths: months,
            fundLoanPaidMonths: paid,
            fundLoanStartYear: startY,
            fundLoanStartMonth: startM,
          });
          setSaved(true);
        }}
      />
    </Card>
  );
}

/* --------------------------------------------------- ۳) مدیریت اعضا */

function MembersManager() {
  const { data, addMember, updateMember, deleteMember, setMemberStatus } = useApp();
  const theme = useTheme();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [sharesText, setSharesText] = useState('1');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [baseText, setBaseText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const openAdd = () => {
    setEditingId(null);
    setFullName('');
    setFatherName('');
    setSharesText('1');
    setPhone('');
    setNationalId('');
    setBaseText('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (m: Member) => {
    setEditingId(m.id);
    setFullName(m.fullName);
    setFatherName(m.fatherName);
    setSharesText(String(m.shares));
    setPhone(m.phone);
    setNationalId(m.nationalId);
    setBaseText(String(m.baseUntilAban));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = () => {
    const shares = parsePositiveInt(sharesText);
    const name = fullName.trim();
    if (!name) return setFormError('نام و نام خانوادگی الزامی است.');
    if (shares === null || shares > 10) return setFormError('تعداد سهم باید عددی صحیح بین ۱ تا ۱۰ باشد.');
    const nid = nationalId.trim();
    if (nid && !/^\d{5,15}$/.test(normalizeDigits(nid))) return setFormError('کد ملی باید فقط عدد باشد.');
    const base = baseText.trim() === '' ? shares * data.settings.basePerShareUntilAban1405 : parseAmount(baseText);
    if (base === null) return setFormError('ماندهٔ پایه باید مبلغی معتبر باشد (یا خالی بگذارید).');

    const input = {
      username: editingId ?? '',
      fullName: name,
      fatherName: fatherName.trim(),
      shares,
      phone: phone.trim(),
      nationalId: nid,
      joinedAt: data.members.find((m) => m.id === editingId)?.joinedAt ?? null,
      baseUntilAban: base,
    };
    if (editingId) {
      updateMember(editingId, input);
    } else {
      const m = addMember(input);
      alertDialog('عضو اضافه شد ✓', `${m.fullName} با کد ${m.code} ثبت شد.`);
    }
    setFormOpen(false);
  };

  const closeMembership = (m: Member) => {
    const openLoans = data.loans.filter((l) => l.memberUsername === m.username && l.paidInstallments < l.installments);
    const t = isoToJalali(todayISO());
    const st = memberSettlement(data, m.id, t.jy, t.jm);
    confirmDialog(
      'اتمام عضویت و تسویه',
      `${m.fullName} تسویه می‌شود و از ماه بعد مقرر ماهانه ندارد.\n\n💰 مبلغ قابل پرداخت (این ماه):\n• واریزی‌های انجام‌شده: ${formatRial(st?.contributions ?? 0)}\n• سودِ تا امروز (ماه‌های سپری‌شده — ماه‌های آینده نه): ${formatRial(st?.collectedProfit ?? 0)}\n• ➡ قابل پرداخت نهایی: ${formatRial(st?.netPayout ?? 0)}\n\nسود قراردادیِ ماه‌های آینده پرداخت نمی‌شود.${openLoans.length ? `\n⚠️ ${toFaDigits(openLoans.length)} وام باز دارد (${openLoans.map((l) => l.id).join('، ')}).` : ''}`,
      () => setMemberStatus(m.id, 'closed'),
      { confirmLabel: 'تسویه شد', destructive: true },
    );
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle
        right={<AppButton label="＋ عضو جدید" variant="secondary" onPress={openAdd} style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.two }} />}>
        👥 مدیریت اعضا
      </SectionTitle>

      <Modal visible={formOpen} animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
          <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six }}>
        <View style={{ gap: Spacing.two, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: Spacing.two }}>
          <ThemedText type="smallBold">{editingId ? `ویرایش عضو ${editingId}` : 'عضو جدید'}</ThemedText>
          <TextField label="نام و نام خانوادگی *" value={fullName} onChangeText={setFullName} />
          <TextField label="نام پدر" value={fatherName} onChangeText={setFatherName} />
          <TextField label="تعداد سهم (۱ تا ۱۰) *" value={sharesText} onChangeText={setSharesText} keyboardType="numeric" />
          <TextField label="شماره تماس" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <TextField label="کد ملی" value={nationalId} onChangeText={setNationalId} keyboardType="numeric" />
          <AmountField
            label="ماندهٔ پایه تا پایان آبان (ریال)"
            value={baseText}
            onChangeText={setBaseText}
            keyboardType="numeric"
            hint="خالی = سهم × مبلغ پایه"
          />
          {formError ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {formError}
            </ThemedText>
          ) : null}
          <View style={styles.row}>
            <AppButton label="ذخیره" variant="primary" onPress={handleSave} style={{ flex: 1 }} />
            <AppButton label="انصراف" variant="ghost" onPress={() => setFormOpen(false)} style={{ flex: 1 }} />
          </View>
        </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {data.members.length === 0 ? (
        <EmptyState title="عضوی نیست" message="با دکمهٔ «＋ عضو جدید» اضافه کنید." />
      ) : (
        [...data.members]
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((m) => (
            <View key={m.id} style={[styles.manageRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.row}>
                  <ThemedText type="smallBold" style={{ flex: 1 }}>
                    {m.fullName} ({m.code})
                  </ThemedText>
                  {m.status === 'closed' ? <Pill label="تسویه شد" tone="neutral" /> : null}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatNumberFa(m.shares)} سهم
                </ThemedText>
              </View>
              <View style={styles.actionsCol}>
                <AppButton label="ویرایش" variant="ghost" onPress={() => openEdit(m)} style={styles.smallBtn} />
                {m.status === 'active' ? (
                  <AppButton label="اتمام عضویت و تسویه" variant="ghost" onPress={() => closeMembership(m)} style={styles.smallBtn} />
                ) : (
                  <AppButton label="فعال‌سازی دوباره" variant="ghost" onPress={() => setMemberStatus(m.id, 'active')} style={styles.smallBtn} />
                )}
                <AppButton
                  label="✕ حذف"
                  variant="ghost"
                  onPress={() =>
                    confirmDialog('حذف عضو', `${m.fullName} و همهٔ واریزی‌هایش حذف می‌شوند. مطمئن هستید؟`, () => deleteMember(m.id), {
                      confirmLabel: 'حذف',
                      destructive: true,
                    })
                  }
                  style={styles.smallBtn}
                />
              </View>
            </View>
          ))
      )}
    </Card>
  );
}

/* ------------------------------------------ بک‌آپ (نسخهٔ پشتیبان) */

function BackupCard() {
  const { data, restoreBackup } = useApp();
  const restoreFromFile = async () => {
    const text = await pickBackupFile();
    if (!text) return;
    const parsed = parseBackup(text);
    if (!parsed.ok) return alertDialog('فایل معتبر نیست', parsed.error);
    confirmDialog(
      'بازیابی از فایل پشتیبان',
      'همهٔ داده‌های فعلی با محتوای فایل جایگزین می‌شود. مطمئنید؟',
      () => {
        const result = restoreBackup(text);
        alertDialog(result.ok ? 'بازیابی انجام شد' : 'بازیابی ناموفق', result.ok ? 'داده‌ها از فایل پشتیبان جایگزین شدند.' : result.error);
      },
      { confirmLabel: 'بازیابی' },
    );
  };
  const [busy, setBusy] = useState(false);
  const target = { token: data.settings.baleBotToken, channelId: data.settings.baleBackupChannel ?? '' };
  const configured = baleConfigured(target);

  const sendNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await runBaleBackup(data.settings, data, { force: true });
      if (!res) {
        alertDialog(
          'بک‌آپ',
          'کانال بک‌آپ هنوز تعیین نشده است. اول در کارت «بله»، «کانال بک‌آپ برنامه» را وارد و ذخیره کنید.',
        );
      } else {
        alertDialog(res.ok ? 'بک‌آپ ارسال شد ✓' : 'ارسال بک‌آپ', res.message);
      }
    } catch {
      alertDialog('خطا', 'ارسال بک‌آپ ممکن نشد؛ اینترنت را بررسی کنید.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>💾 بک‌آپ — نسخهٔ پشتیبان</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        با «ارسال بک‌آپ»، همهٔ اطلاعات صندوق (اعضا، واریزها، وام‌ها، تنظیمات) به‌صورت فایل در «کانال بک‌آپ» بله قرار می‌گیرد.
        {configured ? ' هر روز هم خودکار یک نسخه فرستاده می‌شود.' : ' ⚠ اول در کارت «بله»، «کانال بک‌آپ برنامه» را وارد و ذخیره کنید.'}
      </ThemedText>
      <View style={styles.row}>
        <AppButton
          label={busy ? 'در حال ارسال…' : '📤 ارسال بک‌آپ به کانال بله'}
          variant="primary"
          disabled={busy}
          onPress={() => {
            void sendNow();
          }}
          style={{ flex: 1 }}
        />
        <AppButton
          label="⬇ دانلود فایل بک‌آپ"
          variant="secondary"
          onPress={() => downloadBackup(buildBackupJson(data), backupFilename())}
          style={{ flex: 1 }}
        />
      </View>
      <AppButton label="⬆ بازیابی از فایل" variant="ghost" onPress={() => void restoreFromFile()} />
    </Card>
  );
}

function BaleCard() {
  const { data, setBaleSettings, updateSettings } = useApp();
  const theme = useTheme();

  const [token, setToken] = useState(data.settings.baleBotToken);
  const [channelId, setChannelId] = useState(data.settings.baleChannelId);
  const [backupChannel, setBackupChannel] = useState(data.settings.baleBackupChannel ?? '');
  const [overdueChannel, setOverdueChannel] = useState(data.settings.baleOverdueChannel ?? '');
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState<'reports' | 'backup' | 'overdue' | null>(null);

  const testSend = async (kind: 'reports' | 'backup' | 'overdue') => {
    if (testing) return;
    setTesting(kind);
    try {
      if (kind === 'overdue') {
        const last = await sendOverdueReport(data, { token, channelId: overdueChannel }, todayISO());
        // ارسال دستی گزارش امروز حساب می‌شود؛ ارسال خودکار همان روز تکرار نمی‌شود
        if (last.ok || last.uncertain) updateSettings({ overdueReportSentDay: overdueSendWindow(todayISO()) });
        const outcome = baleSendOutcome(last);
        alertDialog(outcome.title, outcome.message);
        return;
      }
      const target = { token, channelId: kind === 'reports' ? channelId : backupChannel };
      const result = await sendBaleText(
        target,
        kind === 'reports' ? '✅ تست کانال گزارشات — صندوق شب‌زنده‌داران' : '✅ تست کانال بک‌آپ — صندوق شب‌زنده‌داران',
      );
      const outcome = baleSendOutcome(result);
      alertDialog(outcome.title, outcome.message);
    } finally {
      setTesting(null);
    }
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>🔗 بله (Bale) — سه کانال</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        توکن ربات و شناسهٔ کانال‌ها را از «@BotBale» بگیرید. «گزارشات»: فیش‌ها و خروجی هر صفحه. «بک‌آپ»: فقط نسخهٔ پشتیبان. «معوقات»: فقط
        قسط‌های معوق و کسری واریز؛ خودکار در روزهای ۱، ۱۱ و ۲۱ هر ماه، اگر برنامه آن روز باز شود.
      </ThemedText>
      <TextField label="توکن ربات بله" value={token} onChangeText={(t) => { setToken(t); setSaved(false); }} placeholder="مثال: 123456789:ABCdef…" />
      <TextField label="کانال گزارشات (فیش‌ها و PDF)" value={channelId} onChangeText={(t) => { setChannelId(t); setSaved(false); }} placeholder="@channel یا شناسهٔ عددی" />
      <TextField label="کانال بک‌آپ برنامه" value={backupChannel} onChangeText={(t) => { setBackupChannel(t); setSaved(false); }} placeholder="@channel یا شناسهٔ عددی" />
      <TextField label="کانال معوقات" value={overdueChannel} onChangeText={(t) => { setOverdueChannel(t); setSaved(false); }} placeholder="@channel یا شناسهٔ عددی" />
      <View style={styles.row}>
        <AppButton
          label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ تنظیمات'}
          variant="primary"
          onPress={() => {
            setBaleSettings({ token, channelId, backupChannel, overdueChannel });
            setSaved(true);
          }}
          style={{ flex: 1 }}
        />
        <AppButton
          label={testing === 'reports' ? 'در حال تست…' : 'تست گزارشات'}
          variant="secondary"
          disabled={testing !== null}
          onPress={() => {
            void testSend('reports');
          }}
          style={{ flex: 1 }}
        />
        <AppButton
          label={testing === 'overdue' ? 'در حال ارسال…' : '📣 گزارش اقساط معوق الان'}
          variant="secondary"
          disabled={testing !== null}
          onPress={() => {
            confirmDialog('ارسال گزارش', 'گزارش اقساط معوق و واریزهای عقب‌افتاده الان به کانال معوقات فرستاده شود؟', () => {
              void testSend('overdue');
            });
          }}
          style={{ flex: 1 }}
        />
        <AppButton
          label={testing === 'backup' ? 'در حال تست…' : 'تست بک‌آپ'}
          variant="secondary"
          disabled={testing !== null}
          onPress={() => {
            void testSend('backup');
          }}
          style={{ flex: 1 }}
        />
      </View>
      {baleConfigured({ token: data.settings.baleBotToken, channelId: data.settings.baleChannelId }) ? (
        <ThemedText type="small" themeColor="textSecondary">
          وضعیت فعلی: تنظیمات بله ذخیره شده است
          {data.settings.baleBackupChannel ? ' — هر بک‌آپ در کانال بک‌آپ هم قرار می‌گیرد.' : ' — کانال بک‌آپ هنوز تعیین نشده است.'}
        </ThemedText>
      ) : (
        <ThemedText type="small" style={{ color: theme.warning }}>
          هنوز توکن/کانال ذخیره نشده است؛ ارسال‌ها غیرفعال‌اند.
        </ThemedText>
      )}
    </Card>
  );
}

function formatNumberFa(n: number): string {
  return toFaDigits(n);
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingBottom: Spacing.six,
  },
  row: { flexDirection: 'row', gap: Spacing.two },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: Spacing.two,
  },
  actionsCol: { gap: 2 },
  smallBtn: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.two },
});

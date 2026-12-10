/**
 * «تنظیمات» — فقط برای حسابدار (نقش «مدیر»).
 * ۱) موجودی صندوق (مهم) · ۲) مقادیر مالی قابل ویرایش · ۳) مدیریت اعضا (افزودن/ویرایش/حذف/اتمام عضویت و تسویه)
 * ۴) مدیریت وام‌ها (چک و ویرایش مبلغ‌ها، درصد سود، اقساط) · ۵) بله (ارسال خروجی‌ها)
 */

import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AppButton, Card, EmptyState, Money, Pill, SectionTitle, TextField } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { UpdateCard } from '@/shared/components/update-card';
import { ROLE_LABELS, useAuth } from '@/shared/domain/auth';
import { showOnboarding } from '@/shared/components/onboarding';
import { resolveReviewTargets } from '@/shared/domain/reviewers';
import { fundLoanDueInMonth, fundLoanRemainingCount, fundLoanRemainingTotal, memberSettlement, onLoanMonthlyInstallment, onLoanNetMonthly } from '@/shared/domain/calc';
import { SETTINGS } from '@/shared/domain/seed';
import { useApp } from '@/shared/domain/store';
import type { Loan, Member } from '@/shared/domain/types';
import { backupFilename, buildBackupJson, downloadBackup } from '@/shared/utils/backup';
import { baleConfigured, baleSendOutcome, sendBaleText } from '@/shared/utils/bale';
import { runBaleBackup } from '@/shared/utils/drive-backup';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatRial, normalizeDigits, parseAmount, parsePositiveInt, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, isoToJalali, todayISO } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const theme = useTheme();

  // نسخهٔ عضو/مدیر: تنظیمات شخصی — راهنما، بروزرسانی و خروج از حساب
  if (user?.role !== 'accountant') {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader title="تنظیمات" subtitle="تنظیمات شخصی شما">
            <AppButton label="راهنمای برنامه" variant="secondary" onPress={() => showOnboarding()} />
            <AppButton
              label="خروج از حساب"
              variant="ghost"
              onPress={() =>
                confirmDialog('خروج', 'از حساب خود خارج می‌شوید؟', () => {
                  logout();
                  router.replace('/');
                })
              }
            />
          </ScreenHeader>

          <UpdateCard />
          <TextSizeCard />

          <Card style={{ gap: Spacing.one }}>
            <SectionTitle>درباره</SectionTitle>
            <ThemedText type="small" style={{ color: theme.primary }}>
              حسابِ این دستگاه: {user?.username} ({ROLE_LABELS[user?.role ?? 'member']}) — اعلان‌ها فقط برای همین حساب نمایش
              داده می‌شود؛ با «خروج از حساب» و ورود نفر بعدی، اعلان‌های او جدا می‌شود.
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              صندوق قرض‌الحسنه شب‌زنده‌داران — نسخهٔ عضو. سوابق واریز و وام خود را در برگه‌های «واریز ماهانه»، «وام‌ها» و
              «گزارش عضو» ببینید. مدیریت مالی صندوق فقط در نسخهٔ حسابدار است.
            </ThemedText>
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تنظیمات" subtitle="موجودی، مقادیر مالی، اعضا، وام‌ها و بله">
          <AppButton label="راهنمای برنامه" variant="secondary" onPress={() => showOnboarding()} />
          <AppButton
            label="خروج از حساب"
            variant="ghost"
            onPress={() =>
              confirmDialog('خروج', 'از حساب خود خارج می‌شوید؟', () => {
                logout();
                router.replace('/');
              })
            }
          />
          <SyncButton />
        </ScreenHeader>

        <BalanceCard />
        <FinancialValuesCard />
        <FundLoanCard />
        <MembersManager />
        <AccountsManager />
        <ReviewersCard />
        <LoansManager />
        <BaleCard />
        <BackupCard />
        <CloudCard />
        <DriveBackupCard />
        <UpdateCard />
        <TextSizeCard />

        <Card style={{ gap: Spacing.one }}>
          <SectionTitle>درباره</SectionTitle>
          <ThemedText type="small" style={{ color: theme.primary }}>
            حسابِ این دستگاه: {user?.username} ({ROLE_LABELS[user?.role ?? 'accountant']}) — اعلان‌ها فقط برای همین حساب نمایش
            داده می‌شود؛ با «خروج از حساب» و ورود نفر بعدی، اعلان‌های او جدا می‌شود.
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            صندوق قرض‌الحسنه شب‌زنده‌داران — نسخهٔ حسابدار. داده‌ها روی همین دستگاه ذخیره می‌شوند؛ از صفحهٔ «اعضا» فایل
            پشتیبان بگیرید.
          </ThemedText>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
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
  const [token, setToken] = useState(data.settings.cloudSyncToken);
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
      <TextField
        label="توکن همگام‌سازی (سری)"
        value={token}
        onChangeText={(t) => { setToken(t); setSaved(false); }}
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
            setCloudSettings({ url: url.trim(), token: token.trim() });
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
            setCloudSettings({ url: url.trim(), token: token.trim() });
            const message = await syncData({ url: url.trim(), token: token.trim() });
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
        هشدار «واریزهای در انتظار بررسی» فقط برای «یک مدیر + یک حسابدار» می‌رود، نه همه. اگر انتخاب نکنید، خودکار «نفر اول»
        هر نقش (بر اساس نام کاربری) مسئول است ({targets.manager} و {targets.accountant}). با تأیید هر واریز توسط هر کدام،
        برای دیگری هم بسته می‌شود.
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

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>☁ پشتیبان خودکار گوگل‌درایو</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        با فعال‌سازی، هر ۵ دقیقه آخرین داده‌ها در یک فایل «sandogh-backup-latest.json» داخل پوشهٔ
        درایو به‌روز می‌شود (فایل تکراری ساخته نمی‌شود). «شناسهٔ کلاینت گوگل» (Client ID) را یک‌بار در Google Cloud Console
        می‌سازید و «شناسهٔ پوشه» (Folder ID) را از آدرس پوشهٔ گوگل‌درایو برمی‌دارید.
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
        label="شناسهٔ پوشهٔ درایو (Folder ID)"
        value={folderId}
        onChangeText={(t) => {
          setFolderId(t);
          setSaved(false);
        }}
        autoCapitalize="none"
        autoCorrect={false}
      />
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

/* ------------------------------------------ مدیریت حساب‌های ورود (رمز/ایمیل) */

function AccountsManager() {
  const { data, setAccountEmail, resetAccountPassword } = useApp();
  const theme = useTheme();
  const [emails, setEmails] = useState<Record<string, string>>({});

  const accounts = [...data.accounts].sort((a, b) => a.username.localeCompare(b.username));

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>حساب‌های ورود</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        رمز اولیهٔ مدیرها و اعضا «۱۲۳۴» است و با اولین ورود باید عوض شود. با «بازنشانی رمز»، رمز به «۱۲۳۴» برمی‌گردد.
      </ThemedText>
      {accounts.map((a) => (
        <View key={a.username} style={{ gap: Spacing.one, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: Spacing.one }}>
          <ThemedText type="smallBold">
            {a.username} — {ROLE_LABELS[a.role]}
            {a.memberId ? ` (${data.members.find((m) => m.id === a.memberId)?.fullName ?? ''})` : ''}
            {a.mustChangePassword ? ' · رمز اولیه' : ''}
          </ThemedText>
          <View style={{ flexDirection: 'row-reverse', gap: Spacing.one, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="ایمیل بازیابی"
                value={emails[a.username] ?? a.email ?? ''}
                onChangeText={(t) => setEmails({ ...emails, [a.username]: t })}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>
            <AppButton
              label="ذخیره"
              variant="ghost"
              onPress={() => {
                setAccountEmail(a.username, emails[a.username] ?? a.email ?? '');
                alertDialog('ذخیره شد ✓', `ایمیل بازیابی «${a.username}» ذخیره شد.`);
              }}
              style={{ paddingVertical: Spacing.two, paddingHorizontal: Spacing.three }}
            />
            <AppButton
              label="بازنشانی رمز"
              variant="danger"
              onPress={() =>
                confirmDialog(
                  'بازنشانی رمز',
                  `رمز «${a.username}» به ۱۲۳۴ برمی‌گردد و کاربر در ورود بعدی باید رمز جدید تعریف کند؟`,
                  () => {
                    resetAccountPassword(a.username);
                    alertDialog('انجام شد ✓', `رمز «${a.username}» به ۱۲۳۴ بازنشانی شد.`);
                  },
                  { confirmLabel: 'بازنشانی' },
                )
              }
              style={{ paddingVertical: Spacing.two, paddingHorizontal: Spacing.three }}
            />
          </View>
        </View>
      ))}
    </Card>
  );
}

/* --------------------------------------------------- ۱) موجودی صندوق */

function BalanceCard() {
  const { data, setAnnouncedBalance } = useApp();
  const [text, setText] = useState(String(data.settings.announcedAccountBalance));
  const [saved, setSaved] = useState(false);

  return (
    <Card style={{ gap: Spacing.two, borderWidth: 2, borderColor: '#0F766E33' }}>
      <SectionTitle>💰 موجودی صندوق (مهم)</SectionTitle>
      <ThemedText type="title" style={{ textAlign: 'center' }}>
        <Money value={data.settings.announcedAccountBalance} />
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        ماندهٔ اعلامی حساب‌ها — مبنای گزارش‌های «موجودی» و «پول ماه». این مبلغ ثابت است و واریز/اقساط ماه دوباره به آن
        اضافه نمی‌شود.
      </ThemedText>
      <AmountField
        label="مبلغ جدید (ریال)"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setSaved(false);
        }}
        keyboardType="numeric"
        placeholder="مثلاً ۶٬۷۷۰٬۴۳۹٬۰۰۰"
      />
      <AppButton
        label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ موجودی'}
        variant="primary"
        onPress={() => {
          const v = parseAmount(text);
          if (v === null || v < 0) {
            alertDialog('مبلغ نامعتبر', 'یک مبلغ ریالی معتبر وارد کنید.');
            return;
          }
          setAnnouncedBalance(v);
          setSaved(true);
        }}
      />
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
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>💲 مقادیر مالی</SectionTitle>
      <AmountField
        label="واریز مقرر هر ماه — هر سهم (ریال)"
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
  const theme = useTheme();
  const s = data.settings;
  const [monthlyText, setMonthlyText] = useState(String(s.fundLoanMonthlyInstallment));
  const [monthsText, setMonthsText] = useState(String(s.fundLoanMonths));
  const [paidText, setPaidText] = useState(String(s.fundLoanPaidMonths));
  const [startY, setStartY] = useState<number>(s.fundLoanStartYear);
  const [startM, setStartM] = useState<number>(s.fundLoanStartMonth);
  const [onPrincipal, setOnPrincipal] = useState(String(s.onLoanPrincipal));
  const [onMonths, setOnMonths] = useState(String(s.onLoanMonths));
  const [onRate, setOnRate] = useState(String(s.onLoanRatePercent));
  const [saved, setSaved] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [onLoanScheduleOpen, setOnLoanScheduleOpen] = useState(false);

  const remaining = fundLoanRemainingTotal(s);
  const remainingCount = fundLoanRemainingCount(s);

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>💳 وام صندوق (بدهی خود صندوق)</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        وامی که خود صندوق گرفته و دوباره وام می‌دهد (پاس‌ترو) — مبلغش «جز موجودی صندوق» حساب نمی‌شود.
        قسط ماهانه‌اش به‌صورت خودکار در «هزینه‌های ماهانه» و پیش‌بینی ماه بعد کم می‌شود.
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
      <View style={{ gap: Spacing.two, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: Spacing.two }}>
        <ThemedText type="smallBold">🔄 وامِ داده‌شده از محل وام صندوق (پاس‌ترو)</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          طبق قرار جدید، این مبلغ جزءِ «موجودی صندوق» (عدد ناخالص) حساب می‌شود و ماهانه اقساطش از آن کم می‌شود؛ خالصِ هر ماه بین اعضا تقسیم می‌شود.
        </ThemedText>
        <AmountField
          label="مبلغ وام داده‌شده به شخص (ریال)"
          value={onPrincipal}
          onChangeText={(t) => { setOnPrincipal(t); setSaved(false); }}
          keyboardType="numeric"
        />
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <TextField
              label="تعداد ماه‌ها"
              value={onMonths}
              onChangeText={(t) => { setOnMonths(t); setSaved(false); }}
              keyboardType="numeric"
            />
          </View>
          <View style={{ flex: 1 }}>
            <AmountField
              unit="percent"
              label="درصد سود"
              value={onRate}
              onChangeText={(t) => { setOnRate(t); setSaved(false); }}
              keyboardType="numeric"
            />
          </View>
        </View>
        <ThemedText type="smallBold">
          قسط ماهانهٔ وام‌گیرنده: <Money value={onLoanMonthlyInstallment(s)} />
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {`هر ماه: قسط وام‌گیرنده ${formatRial(onLoanMonthlyInstallment(s))} − قسط وام صندوق ${formatRial(fundLoanDueInMonth(s, s.fundLoanStartYear, s.fundLoanStartMonth))} = سود قابل تقسیم ${formatRial(onLoanNetMonthly(s, s.fundLoanStartYear, s.fundLoanStartMonth))} بین اعضا`}
        </ThemedText>
      </View>
      <ThemedText type="smallBold">
        باقیماندهٔ بدهی وام صندوق: <Money value={remaining} /> ({toFaDigits(remainingCount)} قسط)
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        اقساط بانک کمی کم‌وزیاد است؟ مبالغ واقعی را ماه‌به‌ماه در «فهرست اقساط» ثبت کنید (مقدم بر مبلغ ثابت).
        اقساط باقی‌ماندهٔ «وامِ داده‌شده» را هم می‌توانید ماه‌به‌ماه وارد کنید؛ ماهانه از مانده‌اش در «موجودی» کم می‌شود.
      </ThemedText>
      <AppButton label="📋 فهرست اقساط واقعی بانک" variant="ghost" onPress={() => setScheduleOpen(true)} />
      <AppButton label="📋 فهرست اقساط وامِ داده‌شده (اقساط باقی‌مانده)" variant="ghost" onPress={() => setOnLoanScheduleOpen(true)} />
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
          const onP = parseAmount(onPrincipal) ?? 0;
          const onN = parsePositiveInt(onMonths) ?? 1;
          const onR = parseAmount(onRate) ?? 0;
          updateSettings({
            fundLoanMonthlyInstallment: monthly,
            fundLoanMonths: months,
            fundLoanPaidMonths: paid,
            fundLoanStartYear: startY,
            fundLoanStartMonth: startM,
            onLoanPrincipal: onP,
            onLoanMonths: onN,
            onLoanRatePercent: onR,
          });
          setSaved(true);
        }}
      />
      <FundLoanScheduleEditor visible={scheduleOpen} onClose={() => setScheduleOpen(false)} />
      <OnLoanScheduleEditor visible={onLoanScheduleOpen} onClose={() => setOnLoanScheduleOpen(false)} />
    </Card>
  );
}

/** ویرایشگر فهرست اقساط «وامِ داده‌شده» — اقساط باقی‌مانده را ماه‌به‌ماه وارد کنید (مقدم بر مبلغ ثابت) */
function OnLoanScheduleEditor({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { data, updateSettings } = useApp();
  const theme = useTheme();
  const s = data.settings;
  const [rows, setRows] = useState<{ amount: string; paid: boolean }[]>([]);

  useEffect(() => {
    if (!visible) return undefined;
    const t = setTimeout(() => {
      setRows((s.onLoanInstallments ?? []).map((x) => ({ amount: String(x.amount), paid: x.paid })));
    }, 0);
    return () => clearTimeout(t);
  }, [visible, s.onLoanInstallments]);

  const monthLabel = (k: number) => {
    const total = s.fundLoanStartMonth - 1 + k;
    const y = s.fundLoanStartYear + Math.floor(total / 12);
    const m = (total % 12) + 1;
    return `${JALALI_MONTHS[m - 1]} ${toFaDigits(y)}`;
  };

  const save = () => {
    const parsed = rows.map((r) => parseAmount(r.amount));
    if (parsed.some((x) => x === null)) {
      alertDialog('مبلغ نامعتبر', 'مبلغ همهٔ اقساط باید عدد معتبر باشد.');
      return;
    }
    updateSettings({
      onLoanInstallments: rows.map((r, i) => ({ amount: parsed[i] as number, paid: r.paid })),
    });
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
        <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six }}>
          <SectionTitle>📋 فهرست اقساط وامِ داده‌شده</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">
            اقساط باقی‌مانده را ماه‌به‌ماه وارد کنید و وضعیت پرداخت را علامت بزنید. ماه‌های بدون ردیف از «قسط ماهانه»
            استفاده می‌کنند؛ ماهانه از ماندهٔ این وام در «موجودی» کم می‌شود.
          </ThemedText>
          {rows.map((r, k) => (
            <View key={k} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.two }}>
              <ThemedText type="smallBold" style={{ width: 104 }}>
                قسط {toFaDigits(k + 1)} · {monthLabel(k)}
              </ThemedText>
              <View style={{ flex: 1 }}>
                <AmountField
                  label=""
                  unit="count"
                  value={r.amount}
                  onChangeText={(t) => setRows((prev) => prev.map((x, i) => (i === k ? { ...x, amount: t } : x)))}
                  keyboardType="numeric"
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => setRows((prev) => prev.map((x, i) => (i === k ? { ...x, paid: !x.paid } : x)))}
              >
                <Pill label={r.paid ? '✓ پرداخت شد' : 'پرداخت نشده'} tone={r.paid ? 'success' : 'neutral'} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="حذف قسط"
                hitSlop={8}
                onPress={() => setRows((prev) => prev.filter((_, i) => i !== k))}
              >
                <ThemedText type="smallBold" style={{ color: '#C0392B' }}>✕</ThemedText>
              </Pressable>
            </View>
          ))}
          <AppButton
            label="＋ افزودن قسط"
            variant="ghost"
            onPress={() => setRows((prev) => [...prev, { amount: '', paid: false }])}
          />
          <View style={{ flexDirection: 'row-reverse', gap: Spacing.two, marginTop: Spacing.two }}>
            <AppButton label="ذخیره" onPress={save} />
            <AppButton label="انصراف" variant="secondary" onPress={onClose} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** ویرایشگر فهرست اقساط واقعی بانک — ماه‌به‌ماه از ماه شروع (مبالغ کمی کم‌وزیاد) */
function FundLoanScheduleEditor({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { data, updateSettings } = useApp();
  const theme = useTheme();
  const s = data.settings;
  const [rows, setRows] = useState<{ amount: string; paid: boolean }[]>([]);

  useEffect(() => {
    if (!visible) return undefined;
    const t = setTimeout(() => {
      setRows((s.fundLoanInstallments ?? []).map((x) => ({ amount: String(x.amount), paid: x.paid })));
    }, 0);
    return () => clearTimeout(t);
  }, [visible, s.fundLoanInstallments]);

  const monthLabel = (k: number) => {
    const total = s.fundLoanStartMonth - 1 + k;
    const y = s.fundLoanStartYear + Math.floor(total / 12);
    const m = (total % 12) + 1;
    return `${JALALI_MONTHS[m - 1]} ${toFaDigits(y)}`;
  };

  const save = () => {
    const parsed = rows.map((r) => parseAmount(r.amount));
    if (parsed.some((x) => x === null)) {
      alertDialog('مبلغ نامعتبر', 'مبلغ همهٔ اقساط باید عدد معتبر باشد.');
      return;
    }
    updateSettings({
      fundLoanInstallments: rows.map((r, i) => ({ amount: parsed[i] as number, paid: r.paid })),
    });
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: theme.background }}>
        <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.six }}>
          <SectionTitle>📋 فهرست اقساط واقعی بانک</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">
            مبلغ هر قسط را دقیق وارد کنید (کمی کم‌وزیاد اشکالی ندارد) و وضعیت پرداخت را علامت بزنید.
            ماه‌های بدون ردیف، از «قسط ماهانه» استفاده می‌کنند.
          </ThemedText>
          {rows.map((r, k) => (
            <View key={k} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.two }}>
              <ThemedText type="smallBold" style={{ width: 104 }}>
                قسط {toFaDigits(k + 1)} · {monthLabel(k)}
              </ThemedText>
              <View style={{ flex: 1 }}>
                <AmountField
                  label=""
                  unit="count"
                  value={r.amount}
                  onChangeText={(t) => setRows((prev) => prev.map((x, i) => (i === k ? { ...x, amount: t } : x)))}
                  keyboardType="numeric"
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => setRows((prev) => prev.map((x, i) => (i === k ? { ...x, paid: !x.paid } : x)))}
              >
                <Pill label={r.paid ? '✓ پرداخت شد' : 'پرداخت نشده'} tone={r.paid ? 'success' : 'neutral'} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="حذف قسط"
                hitSlop={8}
                onPress={() => setRows((prev) => prev.filter((_, i) => i !== k))}
              >
                <ThemedText type="smallBold" style={{ color: '#C0392B' }}>✕</ThemedText>
              </Pressable>
            </View>
          ))}
          <View style={{ flexDirection: 'row-reverse', gap: Spacing.two, marginTop: Spacing.two }}>
            <AppButton
              label="＋ افزودن قسط بعدی"
              variant="ghost"
              onPress={() => setRows((prev) => [...prev, { amount: '', paid: false }])}
            />
            <AppButton label="ذخیرهٔ فهرست" variant="primary" onPress={save} />
            <AppButton label="بستن" variant="ghost" onPress={onClose} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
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
      joinedAt: null,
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
      `${m.fullName} تسویه می‌شود و از ماه بعد مقرر ماهانه ندارد.\n\n💰 مبلغ قابل پرداخت (این ماه):\n• واریزی‌های انجام‌شده: ${formatRial(st?.contributions ?? 0)}\n• سودِ تا امروز (ماه‌های سپری‌شده — ماه‌های آینده نه): ${formatRial(st?.collectedProfit ?? 0)}\n• سهم او از ماندهٔ بدهی بانک: ${formatRial(st?.bankShare ?? 0)}\n• ➡ قابل پرداخت نهایی: ${formatRial(st?.netPayout ?? 0)}\n\nسود قراردادیِ ماه‌های آینده پرداخت نمی‌شود؛ ماندهٔ بدهی بانک (${toFaDigits(st?.bankRemainingCount ?? 0)} قسط) از سهم او کم شد.${openLoans.length ? `\n⚠️ ${toFaDigits(openLoans.length)} وام باز دارد (${openLoans.map((l) => l.id).join('، ')}).` : ''}`,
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

/* --------------------------------------------------- ۴) مدیریت وام‌ها */

function LoansManager() {
  const { data, addLoan, updateLoan, deleteLoan } = useApp();
  const theme = useTheme();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loanId, setLoanId] = useState('');
  const [borrowerName, setBorrowerName] = useState('');
  const [memberKey, setMemberKey] = useState<string | null>(null);
  const [principalText, setPrincipalText] = useState('');
  const [profitText, setProfitText] = useState('');
  const [pctText, setPctText] = useState(String(data.settings.defaultLoanProfitRate));
  const [installmentsText, setInstallmentsText] = useState('10');
  const [paidText, setPaidText] = useState('0');
  const [disbursedAt, setDisbursedAt] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const memberOptions = [
    { key: '', label: 'غیرعضو (خارج از اعضا)' },
    ...[...data.members]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((m) => ({ key: m.username, label: `${m.fullName} (${m.code})` })),
  ];

  const openAdd = () => {
    setEditingId(null);
    setLoanId('');
    setBorrowerName('');
    setMemberKey(null);
    setPrincipalText('');
    setProfitText('');
    setPctText(String(data.settings.defaultLoanProfitRate));
    setInstallmentsText('10');
    setPaidText('0');
    setDisbursedAt(null);
    setNotes('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (l: Loan) => {
    setEditingId(l.id);
    setLoanId(l.id);
    setBorrowerName(l.borrowerName);
    setMemberKey(l.memberUsername);
    setPrincipalText(String(l.principal));
    setProfitText(String(l.profit));
    setPctText(l.principal > 0 ? String(Math.round((l.profit / l.principal) * 1000) / 10) : '0');
    setInstallmentsText(String(l.installments));
    setPaidText(String(l.paidInstallments));
    setDisbursedAt(l.disbursedAt);
    setNotes(l.notes);
    setFormError(null);
    setFormOpen(true);
  };

  const applyPercent = () => {
    const principal = parseAmount(principalText);
    const pct = parseAmount(pctText);
    if (principal === null || pct === null) {
      setFormError('ابتدا اصل وام و درصد را درست وارد کنید.');
      return;
    }
    setProfitText(String(Math.round((principal * pct) / 100)));
    setFormError(null);
  };

  const handleSave = () => {
    const principal = parseAmount(normalizeDigits(principalText));
    const profit = parseAmount(normalizeDigits(profitText));
    const installments = parsePositiveInt(normalizeDigits(installmentsText));
    const paid = parsePositiveInt(normalizeDigits(paidText)) ?? 0;
    if (!editingId && !loanId.trim()) return setFormError('شماره وام لازم است.');
    if (!borrowerName.trim()) return setFormError('نام وام‌گیرنده لازم است.');
    if (principal === null || principal <= 0) return setFormError('اصل وام را درست وارد کنید.');
    if (profit === null || profit < 0) return setFormError('سود قرارداد را درست وارد کنید.');
    if (!installments || installments <= 0) return setFormError('تعداد اقساط را درست وارد کنید.');
    if (paid > installments) return setFormError('اقساط پرداخت‌شده نمی‌تواند بیشتر از تعداد اقساط باشد.');

    const payload = {
      id: loanId.trim(),
      borrowerName: borrowerName.trim(),
      memberUsername: memberKey || null,
      borrowerType: (memberKey ? 'member' : 'other') as Loan['borrowerType'],
      principal,
      profit,
      installments,
      disbursedAt,
      paidInstallments: paid,
      notes: notes.trim(),
    };
    if (editingId) {
      updateLoan(editingId, payload);
    } else {
      const result = addLoan(payload);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
    }
    setFormOpen(false);
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle
        right={<AppButton label="＋ وام جدید" variant="secondary" onPress={openAdd} style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.two }} />}>
        🏦 مدیریت وام‌ها
      </SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        مبلغ‌ها، درصد سود و اقساط هر وام را چک و ویرایش کنید. «اقساط پرداخت‌شده» طبق شمار اعلامی است.
      </ThemedText>

      {formOpen ? (
        <View style={{ gap: Spacing.two, borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: Spacing.two }}>
          <ThemedText type="smallBold">{editingId ? `ویرایش ${editingId}` : 'وام جدید'}</ThemedText>
          <TextField label="شماره وام *" value={loanId} onChangeText={setLoanId} placeholder="مثلاً وام-19" />
          <TextField label="نام وام‌گیرنده *" value={borrowerName} onChangeText={setBorrowerName} />
          <SelectField label="وام‌گیرنده عضو صندوق است؟" value={memberKey ?? ''} options={memberOptions} onSelect={(k) => setMemberKey(k || null)} />
          <AmountField label="اصل وام (ریال) *" value={principalText} onChangeText={setPrincipalText} keyboardType="numeric" />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <AmountField label="سود قرارداد (ریال) *" value={profitText} onChangeText={setProfitText} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <AmountField unit="percent" label="درصد سود" value={pctText} onChangeText={setPctText} keyboardType="numeric" />
            </View>
          </View>
          <AppButton label="٪ محاسبهٔ سود از درصد" variant="ghost" onPress={applyPercent} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <TextField label="تعداد اقساط *" value={installmentsText} onChangeText={setInstallmentsText} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <TextField label="اقساط پرداخت‌شده" value={paidText} onChangeText={setPaidText} keyboardType="numeric" />
            </View>
          </View>
          <JalaliDatePicker label="تاریخ واریز وام (در صورت داشتن سند)" value={disbursedAt} onChange={setDisbursedAt} />
          <TextField label="توضیحات" value={notes} onChangeText={setNotes} multiline />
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
      ) : null}

      {data.loans.length === 0 ? (
        <EmptyState title="وامی نیست" message="با دکمهٔ «＋ وام جدید» اضافه کنید." />
      ) : (
        [...data.loans]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((l) => (
            <View key={l.id} style={[styles.manageRow, { borderColor: theme.border }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="smallBold">
                  {l.id} — {l.borrowerName}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  اصل <Money value={l.principal} />{'\n'}سود <Money value={l.profit} /> (
                  {l.principal > 0 ? toFaDigits(Math.round((l.profit / l.principal) * 1000) / 10) : '۰'}٪) ·{' '}
                  {formatNumberFa(l.paidInstallments)}/{formatNumberFa(l.installments)} قسط
                </ThemedText>
              </View>
              <View style={styles.actionsCol}>
                <AppButton label="ویرایش" variant="ghost" onPress={() => openEdit(l)} style={styles.smallBtn} />
                <AppButton
                  label="✕ حذف"
                  variant="ghost"
                  onPress={() =>
                    confirmDialog('حذف وام', `${l.id} (${l.borrowerName}) حذف شود؟ رسیدهای آن هم حذف می‌شوند.`, () => deleteLoan(l.id), {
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

/* --------------------------------------------------- ۵) بله */

/* ------------------------------------------ بک‌آپ (نسخهٔ پشتیبان) */

function BackupCard() {
  const { data } = useApp();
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
    </Card>
  );
}

function BaleCard() {
  const { data, setBaleSettings } = useApp();
  const theme = useTheme();

  const [token, setToken] = useState(data.settings.baleBotToken);
  const [channelId, setChannelId] = useState(data.settings.baleChannelId);
  const [backupChannel, setBackupChannel] = useState(data.settings.baleBackupChannel ?? '');
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState<'reports' | 'backup' | null>(null);

  const testSend = async (kind: 'reports' | 'backup') => {
    if (testing) return;
    setTesting(kind);
    try {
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
      <SectionTitle>🔗 بله (Bale) — دو کانال</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        توکن ربات و شناسهٔ کانال‌ها را از «@BotBale» بگیرید. «کانال گزارشات» جای فیش‌های اعضا و خروجی‌های PDF است؛ «کانال
        بک‌آپ» فقط مخصوص نسخه‌های پشتیبان برنامه است.
      </ThemedText>
      <TextField label="توکن ربات بله" value={token} onChangeText={(t) => { setToken(t); setSaved(false); }} placeholder="مثال: 123456789:ABCdef…" />
      <TextField label="کانال گزارشات (فیش‌ها و PDF)" value={channelId} onChangeText={(t) => { setChannelId(t); setSaved(false); }} placeholder="@channel یا شناسهٔ عددی" />
      <TextField label="کانال بک‌آپ برنامه" value={backupChannel} onChangeText={(t) => { setBackupChannel(t); setSaved(false); }} placeholder="@channel یا شناسهٔ عددی" />
      <View style={styles.row}>
        <AppButton
          label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ تنظیمات'}
          variant="primary"
          onPress={() => {
            setBaleSettings({ token, channelId, backupChannel });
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
  row: { flexDirection: 'row-reverse', gap: Spacing.two },
  manageRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: Spacing.two,
  },
  actionsCol: { gap: 2 },
  smallBtn: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.two },
});

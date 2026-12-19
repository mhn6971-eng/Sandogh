/**
 * صفحهٔ «وام‌ها» — شیت‌های «۰۳-ثبت وام» و «۰۴-گزارش وام‌ها» + ثبت رسید قسط (وصول واقعی فقط با فیش تاریخ‌دار).
 * اصل و سود جدا؛ وام = بدهی وام‌گیرنده، نه پول نقد.
 */

import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';

import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { MemberPicker } from '@/shared/components/member-picker';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { SelectField } from '@/shared/components/select-field';
import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AmountText, AppButton, Card, EmptyState, Money, pdfHeadMarker, SectionTitle, TextField } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, useExportRef } from '@/shared/components/pdf-button';
import { SyncButton } from '@/shared/components/sync-button';
import { downloadExcel } from '@/shared/utils/excel';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { ERA_START, loanPenalty, loanReport, settlementBreakdown } from '@/shared/domain/calc';
import { useApp, type LoanInput } from '@/shared/domain/store';
import { useToday } from '@/shared/utils/clock';
import { useAuth } from '@/shared/domain/auth';
import { LOAN_INSTALLMENT_PAY_LABELS, type InstallmentReceipt, type LoanInstallmentPayType } from '@/shared/domain/types';
import { LoanScheduleModal } from './LoanScheduleModal';
import { useTheme } from '@/theme/use-theme';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { baleConfigured, baleSendOutcome, sendBaleText, type BaleSendResult } from '@/shared/utils/bale';
import { buildDailyReportChunks, overdueSendWindow } from '@/shared/domain/daily-report';
import { formatNumber, formatRial, normalizeDigits, parseAmount, parsePositiveInt, toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort, JALALI_MONTHS, todayISO, type ISODate } from '@/shared/utils/jalali';

const EMPTY_LOAN: LoanInput = {
  id: '',
  borrowerName: '',
  memberUsername: null,
  borrowerType: 'member',
  principal: 0,
  profit: 0,
  installments: 10,
  disbursedAt: null,
  paidInstallments: 0,
  notes: '',
};

/** سقف طول دادهٔ عکس سند چک (base64) — جلوگیری از پرشدن حافظهٔ دستگاه */
const MAX_IMAGE_CHARS = 1_500_000;

function SummaryBox({ label, value, tone, wide }: { label: string; value: ReactNode; tone?: string; wide?: boolean }) {
  return (
    <View style={[styles.summaryBox, wide ? { flexBasis: '46%' } : null]}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={tone ? { color: tone } : undefined}>
        {typeof value === 'string' ? <AmountText text={value} /> : value}
      </ThemedText>
    </View>
  );
}

export default function LoansScreen() {
  const { data, updateSettings, addLoan, updateLoan, deleteLoan, closeLoan, addInstallmentReceipt, updateInstallmentReceipt, deleteInstallmentReceipt, addLoanCheck, deleteLoanCheck } = useApp();
  const { user } = useAuth();
  const role = user?.role ?? 'member';
  /** فقط حسابدار وام ثبت/ویرایش/حذف می‌کند و فیش قسط می‌گذارد */
  const canEdit = role === 'accountant';
  const theme = useTheme();
  const exportRef = useExportRef();

  const [year, setYear] = useState<number>(ERA_START.year);
  const [month, setMonth] = useState<number>(ERA_START.month);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<LoanInput>(EMPTY_LOAN);
  /** درصد سود — برای همهٔ وام‌ها دستی قابل انتخاب (سود = اصل × درصد ÷ ۱۰۰) */
  const [pctText, setPctText] = useState(String(data.settings.defaultLoanProfitRate)); // طبق قرار: پیش‌فرض ۲۰٪
  const [formError, setFormError] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptLoanId, setReceiptLoanId] = useState<string | null>(null);
  const [receiptDate, setReceiptDate] = useState<ISODate | null>(null);
  const [receiptAmount, setReceiptAmount] = useState('');
  const [receiptTracking, setReceiptTracking] = useState('');
  const [receiptNotes, setReceiptNotes] = useState('');
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  // فرم ثبت/ویرایش رسید بالای صفحه است؛ هنگام ویرایش از پایین لیست به بالا می‌رویم تا فرم دیده شود
  const pageScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  // ثبت چک اقساط (شماره صیادی / تاریخ / بنام / مبلغ / عکس سند)
  const [checkOpen, setCheckOpen] = useState(false);
  const [checkLoanId, setCheckLoanId] = useState<string | null>(null);
  const [checkSadad, setCheckSadad] = useState('');
  const [checkDate, setCheckDate] = useState<ISODate | null>(null);
  const [checkPayee, setCheckPayee] = useState('');
  const [checkAmount, setCheckAmount] = useState('');
  const [checkImage, setCheckImage] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const today = useToday();
  const report = useMemo(() => loanReport(data, year, month, today), [data, year, month, today]);

  // جستجو در فهرست وام‌ها (نام، شماره وام، کد عضو) — عضو فقط وام‌های خودش را می‌بیند
  const [loanQuery, setLoanQuery] = useState('');
  const [scheduleLoanId, setScheduleLoanId] = useState<string | null>(null);
  // لینک «رفتن به حساب مربوطه» از تراکنش صندوق: جدول اقساط همان وام باز می‌شود
  const openParams = useLocalSearchParams<{ loan?: string }>();
  useEffect(() => {
    const id = typeof openParams.loan === 'string' ? openParams.loan : '';
    if (id) setScheduleLoanId(id);
  }, [openParams.loan]);
  // عضو فقط وام‌ها، چک‌ها و رسیدهای خودش را می‌بیند (با نام کاربری عضو مقایسه می‌شود)
  const myUsername = useMemo(
    () => (role === 'member' ? (data.members.find((m) => m.id === user?.memberId)?.username ?? null) : null),
    [role, data.members, user?.memberId],
  );
  const ownsLoan = (loanId: string | undefined) => {
    if (role !== 'member') return true;
    const loan = data.loans.find((l) => l.id === loanId);
    return !!loan && !!myUsername && loan.memberUsername === myUsername;
  };
  const visibleLoans = useMemo(() => {
    const base = role === 'member' ? report.rows.filter(({ loan }) => ownsLoan(loan.id)) : report.rows;
    const q = loanQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      ({ loan }) =>
        loan.id.toLowerCase().includes(q) ||
        loan.borrowerName.toLowerCase().includes(q) ||
        (loan.memberUsername ?? '').toLowerCase().includes(q),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, loanQuery, role, myUsername, data.loans]);

  /** چک‌های اقساط قابل نمایش — عضو فقط چک‌های وام‌های خودش */
  const visibleChecks = useMemo(() => {
    if (role !== 'member') return data.loanChecks;
    return data.loanChecks.filter((ck) => ownsLoan(ck.loanId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.loanChecks, data.loans, role, myUsername]);

  /** رسیدهای قسط قابل نمایش — عضو فقط رسید وام‌های خودش */
  const visibleReceipts = useMemo(
    () => (role === 'member' ? data.installmentReceipts.filter((rc) => ownsLoan(rc.loanId)) : data.installmentReceipts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.installmentReceipts, data.loans, role, myUsername],
  );

  /** گزارش خروجی: عضو فقط جمع وام‌های خودش را می‌بیند؛ مدیر/حسابدار جمع کل صندوق */
  const exportReport = useMemo(
    () =>
      role === 'member'
        ? loanReport(
            {
              ...data,
              loans: data.loans.filter((l) => ownsLoan(l.id)),
              installmentReceipts: data.installmentReceipts.filter((rc) => ownsLoan(rc.loanId)),
            },
            year,
            month,
            today,
          )
        : report,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, data, report, myUsername, year, month, today],
  );
  const exportMemberName = role === 'member' ? (data.members.find((m) => m.id === user?.memberId)?.fullName ?? '') : '';

  /** اطلاع به عضو: جریمه و معوقِ وام‌های خودش */
  const myPenalty = useMemo(
    () =>
      role === 'member'
        ? visibleLoans.reduce(
            (s, { loan }) => s + loanPenalty(loan, data.settings.latePenaltyRialPerMonth, today, data.installmentReceipts),
            0,
          )
        : 0,
    [visibleLoans, data, role, today],
  );
  const myOverdue = useMemo(
    () => (role === 'member' ? visibleLoans.reduce((s, { schedule }) => s + schedule.overdueAmount, 0) : 0),
    [visibleLoans, role],
  );

  const loanOptions = data.loans.map((l) => ({ key: l.id, label: `${l.id} — ${l.borrowerName}` }));

  const openAdd = () => {
    setEditingId(null);
    const next = String(data.loans.length + 1).padStart(2, '0');
    setForm({ ...EMPTY_LOAN, id: `وام-${next}` });
    setPctText(String(data.settings.defaultLoanProfitRate));
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (id: string) => {
    const l = data.loans.find((x) => x.id === id);
    if (!l) return;
    setEditingId(id);
    setForm({
      id: l.id,
      borrowerName: l.borrowerName,
      memberUsername: l.memberUsername,
      borrowerType: l.borrowerType,
      principal: l.principal,
      profit: l.profit,
      installments: l.installments,
      disbursedAt: l.disbursedAt,
      paidInstallments: l.paidInstallments,
      installmentPayType: l.installmentPayType,
      notes: l.notes,
    });
    setPctText(l.principal > 0 ? String(Math.round((l.profit / l.principal) * 1000) / 10) : '0');
    setFormError(null);
    setFormOpen(true);
  };

  /** بستن فرم وام (ثبت یا ویرایش) */
  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
  };

  const handleSaveLoan = () => {
    const principal = parseAmount(normalizeDigits(String(form.principal ?? '')));
    const profit = parseAmount(normalizeDigits(String(form.profit ?? '')));
    const installments = parsePositiveInt(normalizeDigits(String(form.installments ?? '')));
    const paid = parsePositiveInt(normalizeDigits(String(form.paidInstallments ?? ''))) ?? 0;
    if (!form.borrowerName.trim()) return setFormError('نام وام‌گیرنده لازم است.');
    if (!principal || principal <= 0) return setFormError('اصل وام را درست وارد کنید.');
    if (!installments || installments <= 0) return setFormError('تعداد اقساط را درست وارد کنید.');
    if (paid > installments) return setFormError('اقساط پرداخت‌شده نمی‌تواند بیشتر از تعداد اقساط باشد.');
    const payload: LoanInput = {
      ...form,
      borrowerName: form.borrowerName.trim(),
      memberUsername: form.borrowerType === 'member' ? form.memberUsername : null,
      principal,
      profit: profit && profit > 0 ? profit : 0,
      installments,
      paidInstallments: paid,
    };
    const commit = () => {
      if (editingId) {
        updateLoan(editingId, payload);
      } else {
        const result = addLoan(payload);
        if (!result.ok) return setFormError(result.error);
      }
      closeForm();
    };
    confirmDialog(
      editingId ? 'ذخیرهٔ تغییرات وام' : 'ثبت وام جدید',
      editingId ? `تغییرات ${editingId} (${payload.borrowerName}) ذخیره شود؟` : `وام ${payload.borrowerName} ثبت شود؟`,
      commit,
      { confirmLabel: 'ذخیره', destructive: false },
    );
  };

  const resetReceiptForm = () => {
    setReceiptOpen(false);
    setEditingReceiptId(null);
    setReceiptLoanId(null);
    setReceiptDate(null);
    setReceiptAmount('');
    setReceiptTracking('');
    setReceiptNotes('');
    setReceiptImage(null);
    setReceiptError(null);
  };

  const pickReceiptImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const uri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
      if (uri.length > MAX_IMAGE_CHARS) {
        alertDialog('حجم عکس زیاد است', 'عکس فیش حجم زیادی دارد؛ لطفاً عکس کوچک‌تری انتخاب کنید.');
        return;
      }
      setReceiptImage(uri);
    } catch {
      alertDialog('خطا', 'انتخاب عکس ممکن نشد.');
    }
  };

  const openReceiptEdit = (rc: InstallmentReceipt) => {
    setEditingReceiptId(rc.id);
    setReceiptLoanId(rc.loanId);
    setReceiptDate(rc.date);
    setReceiptAmount(String(rc.amount));
    setReceiptTracking(rc.trackingNumber ?? '');
    setReceiptNotes(rc.notes ?? '');
    setReceiptImage(rc.receiptImage ?? null);
    setReceiptError(null);
    setReceiptOpen(true);
  };

  /** ارسال دستی گزارش «اقساط معوق و واریزها» به کانال بله (همان گزارش ارسال خودکار) */
  const sendOverdueNow = async () => {
    const target = { token: data.settings.baleBotToken, channelId: data.settings.baleOverdueChannel ?? '' };
    if (!baleConfigured(target)) {
      alertDialog('کانال بله تنظیم نشده', 'توکن ربات و شناسهٔ کانال «اقساط معوق و واریزها» را در تنظیمات (بخش بله) ذخیره کنید.');
      return;
    }
    const today = todayISO();
    let last: BaleSendResult = { ok: true, confirmed: true } as BaleSendResult;
    for (const chunk of buildDailyReportChunks(data, today)) {
      last = await sendBaleText(target, chunk);
      if (!last.ok && !last.uncertain) break;
    }
    // ارسال دستی امروز حساب می‌شود؛ ارسال خودکار همان روز تکرار نمی‌شود
    if (last.ok || last.uncertain) updateSettings({ overdueReportSentDay: overdueSendWindow(today) });
    const outcome = baleSendOutcome(last);
    alertDialog(outcome.title, outcome.message);
  };

  const handleSaveReceipt = () => {
    const amount = parseAmount(normalizeDigits(receiptAmount));
    if (!amount || amount <= 0) return setReceiptError('مبلغ رسید را درست وارد کنید.');
    const input = {
      loanId: receiptLoanId ?? '',
      date: receiptDate,
      amount,
      trackingNumber: receiptTracking.trim() || null,
      notes: receiptNotes.trim(),
      receiptImage,
    };
    const commit = () => {
      const result = editingReceiptId ? updateInstallmentReceipt(editingReceiptId, input) : addInstallmentReceipt(input);
      if (!result.ok) return setReceiptError(result.error);
      resetReceiptForm();
    };
    confirmDialog(
      editingReceiptId ? 'ذخیرهٔ ویرایش رسید' : 'ثبت رسید قسط',
      editingReceiptId ? 'تغییرات این رسید ذخیره شود؟' : 'این رسید قسط ثبت شود؟',
      commit,
      { confirmLabel: 'ذخیره', destructive: false },
    );
  };

  const pickCheckImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const uri = asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri;
      if (uri.length > MAX_IMAGE_CHARS) {
        alertDialog('حجم عکس زیاد است', 'عکس سند چک حجم زیادی دارد؛ لطفاً عکس کوچک‌تری انتخاب کنید.');
        return;
      }
      setCheckImage(uri);
    } catch {
      alertDialog('خطا', 'انتخاب عکس ممکن نشد.');
    }
  };

  const handleSaveCheck = () => {
    const amount = parseAmount(normalizeDigits(checkAmount));
    if (!checkLoanId) return setCheckError('انتخاب وام لازم است.');
    if (!checkSadad.trim()) return setCheckError('شماره صیادی چک لازم است.');
    if (!checkPayee.trim()) return setCheckError('بنام چه کسی ثبت شده را وارد کنید.');
    if (!amount || amount <= 0) return setCheckError('مبلغ چک را درست وارد کنید.');
    const result = addLoanCheck({
      loanId: checkLoanId,
      sadadNumber: checkSadad.trim(),
      issueDate: checkDate,
      payee: checkPayee.trim(),
      amount,
      image: checkImage,
      notes: '',
    });
    if (!result.ok) return setCheckError(result.error);
    setCheckOpen(false);
    setCheckLoanId(null);
    setCheckSadad('');
    setCheckDate(null);
    setCheckPayee('');
    setCheckAmount('');
    setCheckImage(null);
    setCheckError(null);
  };

  /** بدنهٔ فرم وام — هم بالای صفحه برای «ثبت جدید»، هم داخل خود کارتِ همان وام برای «ویرایش» */
  const loanFormBody = (
    <>
      <TextField label="شماره وام" value={form.id} onChangeText={(t) => setForm({ ...form, id: t })} editable={!editingId} placeholder="وام-19" />
      <TextField label="نام وام‌گیرنده" value={form.borrowerName} onChangeText={(t) => setForm({ ...form, borrowerName: t })} />
      <SelectField
        label="نوع وام‌گیرنده"
        value={form.borrowerType}
        options={[
          { key: 'member', label: 'عضو صندوق' },
          { key: 'other', label: 'خارج از اعضا' },
        ]}
        onSelect={(key) => {
          const t = key as 'member' | 'other';
          const rate = t === 'other' ? data.settings.defaultLoanProfitRateOther : data.settings.defaultLoanProfitRate;
          setPctText(String(rate));
          setForm({ ...form, borrowerType: t, profit: Math.round((form.principal * rate) / 100) });
        }}
      />
      {form.borrowerType === 'member' ? (
        <MemberPicker
          members={data.members}
          selectedId={form.memberUsername}
          onSelect={(id) => setForm({ ...form, memberUsername: id || null })}
          label="عضو وام‌گیرنده"
        />
      ) : null}
      <AmountField
        label="اصل وام (ریال)"
        value={form.principal ? toFaDigits(form.principal) : ''}
        onChangeText={(t) => setForm({ ...form, principal: parseAmount(normalizeDigits(t)) ?? 0 })}
        keyboardType="number-pad"
      />
      <AmountField
        unit="percent"
      label="درصد سود (برای همهٔ وام‌ها قابل انتخاب)"
        value={pctText}
        onChangeText={(t) => {
          setPctText(t);
          const pct = parseAmount(normalizeDigits(t)) ?? 0;
          setForm((f) => ({ ...f, profit: Math.round((f.principal * pct) / 100) }));
        }}
        keyboardType="numeric"
        hint="سود = اصل × درصد ÷ ۱۰۰ — درصد هر وام را خودتان انتخاب می‌کنید"
      />
      <AmountField
        label="سود قرارداد (ریال)"
        value={form.profit ? toFaDigits(form.profit) : ''}
        onChangeText={(t) => {
          const profit = parseAmount(normalizeDigits(t)) ?? 0;
          setForm({ ...form, profit });
          setPctText(form.principal > 0 ? String(Math.round((profit / form.principal) * 1000) / 10) : '0');
        }}
        keyboardType="number-pad"
      />
      <TextField
        label="تعداد اقساط"
        value={String(form.installments)}
        onChangeText={(t) => setForm({ ...form, installments: parsePositiveInt(normalizeDigits(t)) ?? 10 })}
        keyboardType="number-pad"
      />
      <SelectField
        label="نوع واریز اقساط"
        value={form.installmentPayType ?? 'none'}
        options={[
          { key: 'none', label: '—' },
          { key: 'paper-check', label: 'چک کاغذی' },
          { key: 'e-check', label: 'چک الکترونیکی' },
          { key: 'booklet', label: 'دفترچه اقساط' },
        ]}
        onSelect={(key) => setForm({ ...form, installmentPayType: key === 'none' ? undefined : (key as LoanInstallmentPayType) })}
      />
      <JalaliDatePicker
        label="تاریخ واریز وام (شمسی)"
        value={form.disbursedAt}
        onChange={(d) => setForm({ ...form, disbursedAt: d })}
      />
      <TextField
        label="اقساط پرداخت‌شدهٔ اعلامی"
        value={String(form.paidInstallments)}
        onChangeText={(t) => setForm({ ...form, paidInstallments: parsePositiveInt(normalizeDigits(t)) ?? 0 })}
        keyboardType="number-pad"
      />
      <TextField label="شرح / توضیحات" value={form.notes} onChangeText={(t) => setForm({ ...form, notes: t })} />
      {formError ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {formError}
        </ThemedText>
      ) : null}
      <View style={styles.formActions}>
        <AppButton label={editingId ? 'ذخیرهٔ تغییرات' : 'ثبت وام'} onPress={handleSaveLoan} style={{ flex: 1 }} />
        <AppButton label="انصراف" variant="ghost" onPress={closeForm} style={{ flex: 1 }} />
      </View>
    </>
  );

  // فرم رسید: یک‌بار تعریف می‌شود؛ هم بالای صفحه (ثبت جدید) و هم زیر خود رسید (ویرایش) نمایش داده می‌شود
  const receiptFormBody = (
    <>
            <ThemedText type="small" themeColor="textSecondary">
              فقط با «فیش تاریخ‌دار» (تاریخ + شمارهٔ پیگیری) ثبت می‌شود؛ بدون فیش مبلغی حدس زده نمی‌شود.
            </ThemedText>
            <SelectField label="شماره وام" value={receiptLoanId} options={loanOptions} onSelect={setReceiptLoanId} />
            <JalaliDatePicker label="تاریخ فیش (شمسی)" value={receiptDate} onChange={setReceiptDate} />
            <AmountField
              label="مبلغ رسید (ریال)"
              value={receiptAmount}
              onChangeText={setReceiptAmount}
              keyboardType="number-pad"
            />
            <TextField label="شمارهٔ پیگیری فیش" value={receiptTracking} onChangeText={setReceiptTracking} />
            <TextField label="یادداشت" value={receiptNotes} onChangeText={setReceiptNotes} />
            {receiptImage ? (
              <View style={styles.receiptRow}>
                <Image source={{ uri: receiptImage }} style={styles.receiptThumb} resizeMode="cover" />
                <AppButton label="تعویض عکس" variant="secondary" onPress={() => void pickReceiptImage()} />
                <AppButton label="حذف عکس" variant="ghost" onPress={() => setReceiptImage(null)} />
              </View>
            ) : (
              <AppButton label="📎 افزودن عکس فیش" variant="secondary" onPress={() => void pickReceiptImage()} />
            )}
            {receiptError ? (
              <ThemedText type="small" style={{ color: theme.danger }}>
                {receiptError}
              </ThemedText>
            ) : null}
            <View style={styles.formActions}>
              <AppButton label={editingReceiptId ? 'ذخیرهٔ ویرایش' : 'ثبت رسید'} onPress={handleSaveReceipt} style={{ flex: 1 }} />
              <AppButton label="انصراف" variant="ghost" onPress={resetReceiptForm} style={{ flex: 1 }} />
            </View>
    </>
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView ref={pageScrollRef} contentContainerStyle={styles.content}>
        <ScreenHeader
          title="وام‌ها"
          subtitle="ثبت قرارداد، گزارش اقساط و معوقه"
        >
          <View style={styles.headerButtons}>
            <SyncButton />
            <AppButton label="🧮 ماشین‌حساب وام" variant="secondary" onPress={() => router.push('/loan-calc')} />
            {canEdit ? <AppButton label="📣 ارسال اقساط معوق به بله" variant="secondary" onPress={() => void sendOverdueNow()} /> : null}
            <PdfButton captureRef={exportRef} filename={`sandogh-loans-${year}-${String(month).padStart(2, '0')}.pdf`} />
            <SendPdfButton captureRef={exportRef} filename={`sandogh-loans-${year}-${String(month).padStart(2, '0')}.pdf`} />
          </View>
            <AppButton
              label="📊 خروجی اکسل"
              variant="secondary"
              onPress={() =>
                downloadExcel('sandogh-loans', [
                  {
                    title: `گزارش وام‌ها — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`,
                    headers: ['شماره', 'نام وام‌گیرنده', 'نام کاربری', 'اصل (ریال)', 'سود (ریال)', 'مانده (ریال)', 'معوق (ریال)'],
                    rows: visibleLoans.map(({ loan, schedule }) => [
                      loan.id,
                      loan.borrowerName,
                      loan.memberUsername ?? '',
                      String(loan.principal),
                      String(loan.profit),
                      String(schedule.remainingTotal),
                      String(schedule.overdueAmount),
                    ]),
                  },
                  ...(visibleChecks.length > 0
                    ? [
                        {
                          title: 'چک‌های اقساط',
                          headers: ['شماره وام', 'شماره صیادی', 'تاریخ چک', 'بنام', 'مبلغ (ریال)', 'سند'],
                          rows: visibleChecks.map((ck) => [
                            ck.loanId,
                            ck.sadadNumber,
                            ck.issueDate ? formatJalaliShort(ck.issueDate) : '',
                            ck.payee,
                            String(ck.amount),
                            ck.image ? 'دارد' : '',
                          ]),
                        },
                      ]
                    : []),
                ])
              }
            />
            <AppButton label="🧾 آرشیو فیش اقساط" variant="secondary" onPress={() => router.push('/receipts-archive?kind=installment')} />
          </ScreenHeader>

        <MonthYearPicker
          year={year}
          month={month}
          onChange={(y, m) => {
            setYear(y);
            setMonth(m);
          }}
        />

        {role === 'member' ? (
          myPenalty > 0 || myOverdue > 0 ? (
            <Card style={{ gap: Spacing.one, borderWidth: 2, borderColor: theme.warning }}>
              <SectionTitle>⚠ اطلاع دربارهٔ اقساط شما</SectionTitle>
              <ThemedText type="small">
                {myOverdue > 0 ? `اقساط عقب‌افتاده: ${formatRial(myOverdue)} — لطفاً پرداخت کنید. ` : ''}
                {myPenalty > 0 ? `جریمهٔ دیرکرد: ${formatRial(myPenalty)}.` : ''}
                {' '}پرداخت در چند نوبت در ماه مانعی ندارد؛ جمع واریزی‌های ماه مبناست.
              </ThemedText>
            </Card>
          ) : null
        ) : (
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>خلاصهٔ ماه {JALALI_MONTHS[month - 1]} {toFaDigits(year)}</SectionTitle>
          <View style={styles.summaryGrid}>
            <SummaryBox label="اصل وام‌های پرداختی" value=<Money value={report.principalTotal} /> />
            <SummaryBox label="جمع قراردادها (اصل + سود)" value=<Money value={report.contractsTotal} /> />
            <SummaryBox label="مانده تا پایان اقساط" value=<Money value={report.remainingTotal} /> />
            <SummaryBox label="قسط مقرر این ماه" value=<Money value={report.dueInMonthTotal} /> />
            <SummaryBox label="معوق تا امروز" value=<Money value={report.overdueTotal} /> tone={theme.danger} />
            <SummaryBox label="جریمهٔ دیرکرد" value=<Money value={report.penaltyTotal} /> tone={report.penaltyTotal > 0 ? theme.warning : undefined} />
            <SummaryBox
              label="وصول با فیش تاریخ‌دار"
              value={report.collectedThisMonth === null ? 'ثبت نشده' : <Money value={report.collectedThisMonth} />}
            />
          </View>
        </Card>
        )}

        {canEdit ? (
        <View style={styles.headerButtons}>
          <AppButton label={formOpen ? 'بستن فرم' : '＋ ثبت وام'} onPress={() => (formOpen ? closeForm() : openAdd())} />
          <AppButton
            label="＋ ثبت رسید قسط"
            variant="secondary"
            onPress={() => {
              if (receiptOpen) return resetReceiptForm();
              setEditingReceiptId(null);
              setReceiptOpen(true);
              setReceiptError(null);
            }}
          />
          <AppButton
            label="＋ ثبت چک اقساط"
            variant="secondary"
            onPress={() => {
              setCheckOpen((v) => !v);
              setCheckError(null);
            }}
          />
        </View>
        ) : null}

        {formOpen && !editingId ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>ثبت وام جدید</SectionTitle>
            {loanFormBody}
          </Card>
        ) : null}

        {receiptOpen && !editingReceiptId ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>ثبت رسید قسط (وصول واقعی)</SectionTitle>
            {receiptFormBody}
          </Card>
        ) : null}

        {checkOpen ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>ثبت چک اقساط</SectionTitle>
            <ThemedText type="small" themeColor="textSecondary">
              شماره صیادی، تاریخ چک، بنام و مبلغ ثبت می‌شود؛ عکس سند چک در «ارشیو اقساط» نگهداری می‌شود.
            </ThemedText>
            <SelectField label="شماره وام" value={checkLoanId} options={loanOptions} onSelect={setCheckLoanId} />
            <TextField label="شماره صیادی چک" value={checkSadad} onChangeText={setCheckSadad} placeholder="شمارهٔ صیادی ۱۶ رقمی" />
            <JalaliDatePicker label="تاریخ چک (شمسی)" value={checkDate} onChange={setCheckDate} />
            <TextField label="چک بنام چه کسی ثبت شده" value={checkPayee} onChangeText={setCheckPayee} />
            <AmountField
              label="مبلغ چک (ریال)"
              value={checkAmount}
              onChangeText={setCheckAmount}
              keyboardType="number-pad"
            />
            <View style={{ gap: 6 }}>
              <ThemedText type="small" themeColor="textSecondary">
                عکس سند چک (اسکن)
              </ThemedText>
              <AppButton
                label={checkImage ? '✓ عکس انتخاب شد — تعویض' : '📷 انتخاب عکس سند چک'}
                variant="secondary"
                onPress={pickCheckImage}
              />
              {checkImage ? <Image source={{ uri: checkImage }} style={styles.checkImagePreview} /> : null}
            </View>
            {checkError ? (
              <ThemedText type="small" style={{ color: theme.danger }}>
                {checkError}
              </ThemedText>
            ) : null}
            <View style={styles.formActions}>
              <AppButton label="ثبت چک" onPress={handleSaveCheck} style={{ flex: 1 }} />
              <AppButton label="انصراف" variant="ghost" onPress={() => setCheckOpen(false)} style={{ flex: 1 }} />
            </View>
          </Card>
        ) : null}

        {data.loans.length === 0 ? (
          <EmptyState title="وامی ثبت نشده" message="با دکمهٔ «＋ ثبت وام» قرارداد جدید ثبت کنید." />
        ) : (
          <View style={{ gap: Spacing.two }}>
            <TextField label="جستجو" value={loanQuery} onChangeText={setLoanQuery} placeholder="جستجوی نام، شماره وام یا کد عضو…" />
            {visibleLoans.length === 0 ? (
              <EmptyState title="وامی پیدا نشد" message="عبارت دیگری جستجو کنید." />
            ) : null}
            {visibleLoans.map(({ loan, schedule, collectedWithReceipt }) => (
              <Card key={loan.id} style={{ gap: Spacing.one }}>
                <View style={styles.loanHeader}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ThemedText type="smallBold">
                      {loan.id} — {loan.borrowerName}
                      {loan.borrowerType === 'member' && loan.memberUsername ? ` (${loan.memberUsername})` : ''}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {loan.borrowerType === 'member' ? `عضو ${data.members.find((m) => m.username === loan.memberUsername)?.fullName ?? ''} — ${loan.memberUsername ?? ''}` : 'خارج از اعضا'} ·{' '}
                      {loan.disbursedAt ? formatJalaliShort(loan.disbursedAt) : 'تاریخ ندارد'}
                      {loan.installmentPayType ? ` · ${LOAN_INSTALLMENT_PAY_LABELS[loan.installmentPayType]}` : ''}
                    </ThemedText>
                  </View>
                  <View style={styles.rowActions}>
                    <AppButton label="جدول اقساط" variant="ghost" onPress={() => setScheduleLoanId(loan.id)} style={styles.rowButton} />
                    {canEdit ? (
                      <>
                        <AppButton label="ویرایش" variant="secondary" onPress={() => openEdit(loan.id)} style={styles.rowButton} />
                        <AppButton
                          label="تسویه و بایگانی"
                          variant="secondary"
                          onPress={() => {
                            const sb = settlementBreakdown(loan);
                            confirmDialog(
                              'تسویه و بایگانی',
                              `${loan.id} — مبلغ تسویه (قاعده: سود فقط تا امروز):\nاصل باقی‌مانده: ${formatRial(sb.unpaidPrincipal)}\nسود ماه‌های آینده بخشیده می‌شود: ${formatRial(sb.remainingProfit)}\nجمع قابل دریافت: ${formatRial(sb.total)}\n\nپس از دریافت مبلغ، «تسویه شد» را بزنید تا به «سابقهٔ وام‌ها» منتقل شود.`,
                              () => closeLoan(loan.id, 'settled'),
                              { confirmLabel: 'تسویه شد' },
                            );
                          }}
                          style={styles.rowButton}
                        />
                        <AppButton
                          label="فسخ و بایگانی"
                          variant="ghost"
                          onPress={() =>
                            confirmDialog('فسخ و بایگانی', `${loan.id} فسخ و به «سابقهٔ وام‌ها» منتقل می‌شود.`, () => closeLoan(loan.id, 'cancelled'), {
                              confirmLabel: 'فسخ شد',
                              destructive: true,
                            })
                          }
                          style={styles.rowButton}
                        />
                        <AppButton
                          label="حذف کامل"
                          variant="danger"
                          onPress={() =>
                            confirmDialog('حذف کامل وام', `${loan.id} (${loan.borrowerName}) برای همیشه حذف شود؟ رسیدهای آن هم حذف می‌شوند — فقط برای ثبت اشتباهی.`, () => deleteLoan(loan.id), {
                              confirmLabel: 'حذف',
                              destructive: true,
                            })
                          }
                          style={styles.rowButton}
                        />
                      </>
                    ) : null}
                  </View>
                </View>
                <View style={styles.summaryGrid}>
                  <SummaryBox
                    label="اصل / سود"
                    wide
                    value={
                      <View style={{ gap: 2, alignItems: 'flex-end' }}>
                        <ThemedText type="smallBold">
                          {'اصل: '}
                          <Money value={loan.principal} />
                        </ThemedText>
                        <ThemedText type="smallBold">
                          {'سود: '}
                          <Money value={loan.profit} />
                        </ThemedText>
                      </View>
                    }
                  />
                  <SummaryBox label="اقساط (پرداخت‌شده/کل)" value={`${toFaDigits(loan.paidInstallments)} از ${toFaDigits(loan.installments)}`} />
                  <SummaryBox label="مبلغ قسط" value=<Money value={schedule.installment} /> />
                  <SummaryBox label="ماندهٔ کل" value=<Money value={schedule.remainingTotal} /> />
                  <SummaryBox label="معوق" value=<Money value={schedule.overdueAmount} /> tone={schedule.overdueAmount > 0 ? theme.danger : undefined} />
                  <SummaryBox
                    label="وصول فیش‌دار ماه"
                    value={collectedWithReceipt === null ? 'ثبت نشده' : <Money value={collectedWithReceipt} />}
                  />
                </View>
                {formOpen && editingId === loan.id ? (
                  <View style={[styles.inlineEditPanel, { borderTopColor: theme.border }]}>
                    <SectionTitle>{`ویرایش «${loan.id}» — ${loan.borrowerName}`}</SectionTitle>
                    {loanFormBody}
                  </View>
                ) : null}
              </Card>
            ))}
          </View>
        )}

        {visibleReceipts.length > 0 ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>رسیدهای قسط ثبت‌شده</SectionTitle>
            {[...visibleReceipts]
              .sort((a, b) => a.loanId.localeCompare(b.loanId) || (b.date ?? '').localeCompare(a.date ?? ''))
              .map((rc, i) => {
                const loan = data.loans.find((l) => l.id === rc.loanId);
                return (
                  <View
                    key={rc.id}
                    style={[styles.receiptItem, { borderTopColor: theme.border }, i === 0 ? { borderTopWidth: 0 } : null]}
                  >
                    {editingReceiptId === rc.id ? (
                      <View style={{ gap: Spacing.two }}>
                        <ThemedText type="smallBold">ویرایش رسید {rc.loanId} · {loan?.borrowerName ?? '؟'}</ThemedText>
                        {receiptFormBody}
                      </View>
                    ) : (
                      <>
                    <ThemedText type="smallBold">
                      {rc.loanId} · {loan?.borrowerName ?? '؟'}
                    </ThemedText>
                    <ThemedText type="small">
                      <Money value={rc.amount} /> · {rc.date ? formatJalaliShort(rc.date) : '—'}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      پیگیری: {rc.trackingNumber || '—'}
                    </ThemedText>
                    <View style={styles.receiptActions}>
                      {rc.receiptImage ? (
                        <AppButton
                          label="📷 عکس فیش"
                          variant="ghost"
                          onPress={() => setReceiptPreview(rc.receiptImage ?? null)}
                        />
                      ) : null}
                      {canEdit ? (
                        <>
                          <AppButton label="ویرایش" variant="ghost" onPress={() => openReceiptEdit(rc)} />
                          <AppButton
                            label="حذف"
                            variant="ghost"
                            onPress={() =>
                              confirmDialog('حذف رسید', 'این رسید قسط حذف شود؟', () => deleteInstallmentReceipt(rc.id), { confirmLabel: 'حذف' })
                            }
                          />
                        </>
                      ) : null}
                    </View>
                      </>
                    )}
                  </View>
                );
              })}
          </Card>
        ) : null}

        {visibleChecks.length > 0 ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>چک‌های ثبت‌شدهٔ اقساط</SectionTitle>
            {visibleChecks
              .map((ck) => {
                const loan = data.loans.find((l) => l.id === ck.loanId);
                return (
                  <View key={ck.id} style={styles.receiptRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <ThemedText type="smallBold">
                        {ck.loanId} — {loan?.borrowerName ?? '؟'} · <Money value={ck.amount} />
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        صیادی: {ck.sadadNumber || '—'} · تاریخ: {ck.issueDate ? formatJalaliShort(ck.issueDate) : '—'} · بنام: {ck.payee || '—'}
                      </ThemedText>
                    </View>
                    {ck.image ? <Image source={{ uri: ck.image }} style={styles.checkThumb} /> : null}
                    {canEdit ? (
                      <AppButton
                        label="حذف"
                        variant="ghost"
                        onPress={() =>
                          confirmDialog('حذف چک', 'این چک اقساط حذف شود؟', () => deleteLoanCheck(ck.id), { confirmLabel: 'حذف' })
                        }
                      />
                    ) : null}
                  </View>
                );
              })}
          </Card>
        ) : null}

        {/* ناحیهٔ خروجی PDF — جدول مرتب برای چاپ A4 */}
        <View ref={exportRef} style={styles.exportArea} collapsable={false}>
          <ExportHeader
            title={
              role === 'member'
                ? `گزارش وام‌های من — ${exportMemberName} — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`
                : `گزارش وام‌ها — ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`
            }
            facts={[
              { label: 'جمع قراردادها (اصل + سود)', value: exportReport.contractsTotal, wide: true },
              { label: 'اصل وام‌های پرداختی', value: exportReport.principalTotal },
              { label: 'قسط مقرر این ماه', value: exportReport.dueInMonthTotal },
              { label: 'معوق تا امروز', value: exportReport.overdueTotal },
              { label: 'وصول با فیش تاریخ‌دار', value: exportReport.collectedThisMonth ?? 0 },
            ]}
          />
          <View {...pdfHeadMarker} style={styles.exportHeadRow}>
            <ThemedText type="smallBold" style={{ width: '12%' }}>شماره</ThemedText>
            <ThemedText type="smallBold" style={{ width: '26%' }}>نام وام‌گیرنده</ThemedText>
            <ThemedText type="smallBold" style={{ width: '15%' }}>اصل (ریال)</ThemedText>
            <ThemedText type="smallBold" style={{ width: '15%' }}>سود (ریال)</ThemedText>
            <ThemedText type="smallBold" style={{ width: '16%' }}>مانده (ریال)</ThemedText>
            <ThemedText type="smallBold" style={{ width: '16%' }}>معوق (ریال)</ThemedText>
          </View>
          {visibleLoans.map(({ loan, schedule }, i) => (
            <View key={`x${loan.id}`} style={[styles.exportRow, i % 2 === 1 ? { backgroundColor: 'rgba(127,127,127,0.08)' } : null]}>
              <ThemedText type="small" style={{ width: '12%' }}>
                {loan.id}
              </ThemedText>
              <ThemedText type="small" style={{ width: '26%' }} numberOfLines={1}>
                {loan.borrowerName}
              </ThemedText>
              <ThemedText type="small" style={{ width: '15%' }}>
                {formatNumber(loan.principal)}
              </ThemedText>
              <ThemedText type="small" style={{ width: '15%' }}>
                {formatNumber(loan.profit)}
              </ThemedText>
              <ThemedText type="small" style={{ width: '16%' }}>
                {formatNumber(schedule.remainingTotal)}
              </ThemedText>
              <ThemedText type="small" style={{ width: '16%' }}>
                {formatNumber(schedule.overdueAmount)}
              </ThemedText>
            </View>
          ))}
          {(() => {
            // جمع هر ستون جدول وام‌ها (ریال)
            const t = visibleLoans.reduce(
              (acc, { loan, schedule }) => ({
                principal: acc.principal + loan.principal,
                profit: acc.profit + loan.profit,
                remaining: acc.remaining + schedule.remainingTotal,
                overdue: acc.overdue + schedule.overdueAmount,
              }),
              { principal: 0, profit: 0, remaining: 0, overdue: 0 },
            );
            return (
              <View style={styles.exportTotalRow}>
                <ThemedText type="smallBold" style={{ width: '12%' }}>جمع</ThemedText>
                <ThemedText type="smallBold" style={{ width: '26%' }}>{formatNumber(visibleLoans.length)} وام</ThemedText>
                <ThemedText type="smallBold" style={{ width: '15%' }}>{formatNumber(t.principal)}</ThemedText>
                <ThemedText type="smallBold" style={{ width: '15%' }}>{formatNumber(t.profit)}</ThemedText>
                <ThemedText type="smallBold" style={{ width: '16%' }}>{formatNumber(t.remaining)}</ThemedText>
                <ThemedText type="smallBold" style={{ width: '16%' }}>{formatNumber(t.overdue)}</ThemedText>
              </View>
            );
          })()}
          {visibleChecks.length > 0 ? (
            <>
              <ThemedText type="smallBold" style={{ marginTop: 12 }}>
                چک‌های اقساط
              </ThemedText>
              <View {...pdfHeadMarker} style={styles.exportHeadRow}>
                <ThemedText type="smallBold" style={{ width: '14%' }}>شماره وام</ThemedText>
                <ThemedText type="smallBold" style={{ width: '20%' }}>شماره صیادی</ThemedText>
                <ThemedText type="smallBold" style={{ width: '14%' }}>تاریخ چک</ThemedText>
                <ThemedText type="smallBold" style={{ width: '20%' }}>بنام</ThemedText>
                <ThemedText type="smallBold" style={{ width: '16%' }}>مبلغ (ریال)</ThemedText>
                <ThemedText type="smallBold" style={{ width: '16%' }}>سند</ThemedText>
              </View>
              {visibleChecks.map((ck, i) => (
                <View key={`chk${ck.id}`} style={[styles.exportRow, i % 2 === 1 ? { backgroundColor: 'rgba(127,127,127,0.08)' } : null]}>
                  <ThemedText type="small" style={{ width: '14%' }}>
                    {ck.loanId}
                  </ThemedText>
                  <ThemedText type="small" style={{ width: '20%' }}>
                    {ck.sadadNumber || '—'}
                  </ThemedText>
                  <ThemedText type="small" style={{ width: '14%' }}>
                    {ck.issueDate ? formatJalaliShort(ck.issueDate) : '—'}
                  </ThemedText>
                  <ThemedText type="small" style={{ width: '20%' }} numberOfLines={1}>
                    {ck.payee || '—'}
                  </ThemedText>
                  <ThemedText type="small" style={{ width: '16%' }}>
                    {formatNumber(ck.amount)}
                  </ThemedText>
                  <ThemedText type="small" style={{ width: '16%' }}>
                    {ck.image ? 'دارد' : '—'}
                  </ThemedText>
                </View>
              ))}
              <View style={styles.exportTotalRow}>
                <ThemedText type="smallBold" style={{ width: '14%' }}>جمع</ThemedText>
                <ThemedText type="smallBold" style={{ width: '20%' }}>{formatNumber(visibleChecks.length)} چک</ThemedText>
                <ThemedText type="smallBold" style={{ width: '14%' }}>—</ThemedText>
                <ThemedText type="smallBold" style={{ width: '20%' }}>—</ThemedText>
                <ThemedText type="smallBold" style={{ width: '16%' }}>
                  {formatNumber(visibleChecks.reduce((s, ck) => s + ck.amount, 0))}
                </ThemedText>
                <ThemedText type="smallBold" style={{ width: '16%' }}>—</ThemedText>
              </View>
            </>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: 8 }}>
              تعداد وام‌های این گزارش: {formatNumber(visibleLoans.length)}
            </ThemedText>
        </View>
        {(() => {
          const archived = data.loans.filter((l) => (l.status ?? 'active') !== 'active');
          if (archived.length === 0) return null;
          return (
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>📑 سابقهٔ وام‌ها (تسویه‌شده / فسخ‌شده)</SectionTitle>
              {archived.map((l) => (
                <View key={l.id} style={styles.loanHeader}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ThemedText type="smallBold">
                      {l.id} — {l.borrowerName}{' '}
                      <ThemedText type="small" style={{ color: l.status === 'settled' ? theme.success : theme.danger }}>
                        {l.status === 'settled' ? 'تسویه‌شده' : 'فسخ‌شده'}
                      </ThemedText>
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      اصل {formatRial(l.principal)} · {l.installments} قسط · {l.paidInstallments} قسط پرداختی ·{' '}
                      {l.closedAt ? formatJalaliShort(l.closedAt) : '—'}
                    </ThemedText>
                  </View>
                </View>
              ))}
            </Card>
          );
        })()}
        <Modal visible={!!receiptPreview} transparent animationType="fade" onRequestClose={() => setReceiptPreview(null)}>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', padding: Spacing.three }} onPress={() => setReceiptPreview(null)}>
            {receiptPreview ? <Image source={{ uri: receiptPreview }} style={styles.previewImage} resizeMode="contain" /> : null}
          </Pressable>
        </Modal>
        <LoanScheduleModal
          loan={data.loans.find((l) => l.id === scheduleLoanId) ?? null}
          onClose={() => setScheduleLoanId(null)}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row-reverse', alignItems: 'flex-start', flexWrap: 'wrap', gap: Spacing.two },
  headerButtons: { flexDirection: 'row', width: '100%', gap: Spacing.two, flexWrap: 'wrap' },
  summaryGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.two },
  summaryBox: {
    flexGrow: 1,
    flexBasis: '30%',
    gap: 2,
    backgroundColor: 'rgba(127,127,127,0.06)',
    borderRadius: 10,
    padding: Spacing.two,
  },
  loanHeader: { flexDirection: 'row-reverse', alignItems: 'flex-start', flexWrap: 'wrap', gap: Spacing.two },
  rowActions: { width: '100%', flexDirection: 'row', gap: Spacing.one, flexWrap: 'wrap' },
  rowButton: { paddingHorizontal: Spacing.two },
  receiptRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: Spacing.two },
  receiptItem: { gap: 2, paddingVertical: Spacing.two, borderTopWidth: 1 },
  receiptThumb: { width: 64, height: 64, borderRadius: 8 },
  receiptActions: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: Spacing.one, marginTop: Spacing.one },
  previewImage: { width: '100%', height: 480, borderRadius: 8 },
  checkThumb: { width: 56, height: 56, borderRadius: 8, resizeMode: 'cover' },
  checkImagePreview: { width: '100%', height: 200, borderRadius: 8, resizeMode: 'contain' },
  inlineEditPanel: {
    width: '100%',
    borderTopWidth: 1,
    marginTop: Spacing.one,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  formActions: { width: '100%', flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  exportArea: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: 900,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
  exportHeadRow: {
    flexDirection: 'row-reverse',
    gap: 4,
    borderBottomWidth: 1.5,
    borderBottomColor: '#444',
    paddingBottom: 4,
  },
  exportTotalRow: {
    flexDirection: 'row-reverse',
    gap: 4,
    borderTopWidth: 1.5,
    borderTopColor: '#444',
    paddingVertical: 6,
    marginTop: 2,
  },
  exportRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    paddingVertical: 6,
    width: '100%',
  },
});

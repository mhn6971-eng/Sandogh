/**
 * پنل بازشونده زیر نام هر عضو: ثبت واریز جدید + فهرست واریزهای او.
 */

import * as ImagePicker from 'expo-image-picker';
import { useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AppButton, Card, Money, Pill, SectionTitle, TextField } from '@/shared/components/ui';
import { StatusPill } from '@/shared/components/status-pill';
import { ERA_START, dueStatusFor, isPaymentLate, paidOfMember, pendingOfMember } from '@/shared/domain/calc';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { PAYMENT_METHODS, isAnnounced, type Member, type PaymentMethod, type PaymentReview } from '@/shared/domain/types';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { baleConfigured, sendBaleDocument, sendBaleText } from '@/shared/utils/bale';
import { formatNumber, formatRial, parseAmount, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, formatJalaliShort, todayISO, type ISODate } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const MAX_IMAGE_CHARS = 1_500_000;

const REVIEW_META: Record<PaymentReview, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  confirmed: { label: 'تأیید شد', tone: 'success' },
  pending: { label: 'در حال بررسی', tone: 'warning' },
  rejected: { label: 'برگشت خورد', tone: 'danger' },
};

export function MemberPaymentPanel({ member }: { member: Member }) {
  const { data, addPayment, updatePayment, deletePayment, setPaymentReview } = useApp();
  const { user } = useAuth();
  const theme = useTheme();

  // نقش‌ها: حسابدار = همه‌چیز · مدیر = فقط تأیید واریز · عضو = ثبت واریز خودش
  const role = user?.role ?? 'member';
  const canApprove = role === 'accountant' || role === 'manager';
  const canEdit = role === 'accountant';
  const canAdd = role === 'accountant' || role === 'member';

  const [year, setYear] = useState<number>(ERA_START.year);
  const [month, setMonth] = useState<number>(ERA_START.month);
  const [amountText, setAmountText] = useState('');
  const [depositDate, setDepositDate] = useState<ISODate | null>(null);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [tracking, setTracking] = useState('');
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [review, setReview] = useState<PaymentReview>('pending');
  const [errors, setErrors] = useState<{ amount?: string }>({});

  // ویرایش واریز ثبت‌شده (مبلغ/تاریخ/پیگیری/توضیحات)
  const [editId, setEditId] = useState<string | null>(null);
  const [editAmountText, setEditAmountText] = useState('');
  const [editDate, setEditDate] = useState<ISODate | null>(null);
  const [editTracking, setEditTracking] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const submitLock = useRef(false);

  const payments = [...data.payments]
    .filter((p) => p.memberId === member.id)
    .sort((a, b) => (a.year === b.year ? b.month - a.month : b.year - a.year));
  const totalConfirmed = payments.filter((p) => p.review === 'confirmed').reduce((s, p) => s + p.amount, 0);
  const totalPending = payments.filter((p) => p.review === 'pending').reduce((s, p) => s + p.amount, 0);

  // یک کارت برای هر ماه (جمع واریزی‌های ماه + وضعیت یکتا) — نه چند ردیف تکراری
  const paymentGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        year: number;
        month: number;
        total: number;
        status: PaymentReview;
        announced: boolean;
        late: boolean;
        lastDate: string | null;
        payments: typeof payments;
      }
    >();
    for (const p of payments) {
      const key = `${p.year}-${p.month}`;
      const g = map.get(key) ?? {
        key,
        year: p.year,
        month: p.month,
        total: 0,
        status: 'confirmed' as PaymentReview,
        announced: false,
        late: false,
        lastDate: null as string | null,
        payments: [] as typeof payments,
      };
      g.total += p.amount;
      g.payments.push(p);
      if (p.review === 'pending') g.status = 'pending';
      else if (p.review === 'rejected' && g.status !== 'pending' && g.payments.every((x) => x.review === 'rejected')) g.status = 'rejected';
      if (isAnnounced(p)) g.announced = true;
      if (isPaymentLate(p)) g.late = true;
      if (p.depositDate && (!g.lastDate || p.depositDate > g.lastDate)) g.lastDate = p.depositDate;
      map.set(key, g);
    }
    return [...map.values()];
  }, [payments]);
  const monthlyDue = member.shares * data.settings.monthlyRatePerShare;

  // وضعیت رنگی ماه انتخاب‌شده در فرم
  const monthStatus = dueStatusFor({
    due: monthlyDue,
    confirmedPaid: paidOfMember(data.payments, member.id, year, month),
    pendingPaid: pendingOfMember(data.payments, member.id, year, month),
    year,
    month,
    today: todayISO(),
  });

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.5,
        base64: true,
      });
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

  const resetForm = () => {
    setAmountText('');
    setDepositDate(null);
    setMethod(null);
    setTracking('');
    setReceiptImage(null);
    setNotes('');
    setReview('pending');
    setErrors({});
  };

  const openEditPayment = (p: (typeof payments)[number]) => {
    setEditId(p.id);
    setEditAmountText(String(p.amount));
    setEditDate(p.depositDate);
    setEditTracking(p.trackingNumber ?? '');
    setEditNotes(p.notes);
  };

  const handleUpdatePayment = () => {
    if (!editId) return;
    const amount = parseAmount(editAmountText);
    if (amount === null || amount <= 0) {
      alertDialog('مبلغ نامعتبر', 'مبلغ ریالی معتبر وارد کنید.');
      return;
    }
    updatePayment(editId, {
      amount,
      depositDate: editDate,
      trackingNumber: editTracking.trim() || null,
      notes: editNotes.trim(),
    });
    setEditId(null);
  };

  const handleSubmit = () => {
    if (submitLock.current) return; // جلوگیری از ثبت دوباره با دوبار زدن دکمه
    const amount = parseAmount(amountText);
    if (amount === null) {
      setErrors({ amount: 'مبلغ ریالی معتبر وارد کنید.' });
      return;
    }
    setErrors({});
    submitLock.current = true;
    setTimeout(() => {
      submitLock.current = false;
    }, 800);

    const result = addPayment({
      memberId: member.id,
      year,
      month,
      amount,
      depositDate,
      method,
      trackingNumber: tracking.trim() || null,
      receiptImage,
      notes: notes.trim(),
      review,
    });
    if (!result.ok) {
      alertDialog('ثبت نشد', result.error);
      return;
    }

    // ارسال خودکار فیش و توضیحات برای حسابدار در بله (در صورت تنظیم بودن)
    const baleTarget = { token: data.settings.baleBotToken, channelId: data.settings.baleChannelId };
    if (baleConfigured(baleTarget) && (receiptImage || notes.trim())) {
      const caption = `📩 فیش جدید — ${member.fullName} (${member.username})\nماه: ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}\nمبلغ: ${formatRial(amount)}\n${tracking.trim() ? `شماره پیگیری: ${toFaDigits(tracking.trim())}\n` : ''}${notes.trim() ? `توضیحات: ${notes.trim()}` : ''}`;
      void (async () => {
        try {
          if (receiptImage) {
            const blob = await (await fetch(receiptImage)).blob();
            await sendBaleDocument(baleTarget, {
              blob,
              filename: `receipt-${member.username}-${year}-${month}.jpg`,
              caption,
            });
          } else {
            await sendBaleText(baleTarget, caption);
          }
        } catch {
          /* بهترین تلاش — پیام داخل برنامه ثبت شده است */
        }
      })();
    }

    const announced = !receiptImage && !tracking.trim() && !depositDate;
    alertDialog(
      'ثبت شد',
      review === 'confirmed'
        ? `واریز ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)} (${announced ? 'اعلامی' : 'دارای سند'}) ثبت و تأیید شد.`
        : `واریز ${JALALI_MONTHS[month - 1]} ${toFaDigits(year)} (${announced ? 'اعلامی' : 'دارای سند'}) ثبت شد و «در حال بررسی» است تا آن را تأیید کنید.`,
    );
    resetForm();
  };

  return (
    <View style={{ gap: Spacing.three, paddingTop: Spacing.two }}>
      <View style={styles.dueRow}>
        <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>
          مبلغ مقرر ماهانهٔ این عضو: <Money value={monthlyDue} /> ({formatNumber(member.shares)} سهم × <Money value={data.settings.monthlyRatePerShare} />)
        </ThemedText>
        <StatusPill status={monthStatus} />
      </View>

      {/* فرم ثبت واریز — حسابدار و خود عضو */}
      {canAdd ? (
      <Card style={{ gap: Spacing.three, borderColor: theme.border, borderWidth: 1 }}>
        <SectionTitle>ثبت واریز جدید</SectionTitle>

        <ThemedText type="smallBold" themeColor="textSecondary">
          ماه و سال مربوط
        </ThemedText>
        <MonthYearPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />

        <AmountField
          label="مبلغ ریالی *"
          value={amountText}
          onChangeText={(t) => {
            setAmountText(t);
            if (errors.amount) setErrors({});
          }}
          keyboardType="numeric"
          placeholder="مثلاً ۴۰,۰۰۰,۰۰۰"
          error={errors.amount ?? null}
        />

        <JalaliDatePicker label="تاریخ واقعی واریز (در صورت داشتن سند)" value={depositDate} onChange={setDepositDate} />

        <View style={{ gap: Spacing.one }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            روش واریز (در صورت داشتن سند)
          </ThemedText>
          <View style={styles.methodRow}>
            {PAYMENT_METHODS.map((m) => {
              const active = method === m.key;
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="button"
                  onPress={() => setMethod(active ? null : m.key)}
                  style={[
                    styles.methodPill,
                    {
                      backgroundColor: active ? theme.primary : theme.backgroundElement,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}>
                  <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.textSecondary }}>
                    {m.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <TextField label="شمارهٔ پیگیری (در صورت داشتن سند)" value={tracking} onChangeText={setTracking} placeholder="اختیاری" />

        <View style={{ gap: Spacing.one }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            عکس فیش (در صورت وجود)
          </ThemedText>
          {receiptImage ? (
            <View style={styles.receiptRow}>
              <Image source={{ uri: receiptImage }} style={styles.receiptThumb} resizeMode="cover" />
              <AppButton label="حذف عکس" variant="ghost" onPress={() => setReceiptImage(null)} />
            </View>
          ) : (
            <AppButton label="📎 انتخاب عکس فیش" variant="secondary" onPress={pickImage} />
          )}
        </View>

        <TextField
          label="توضیحات (در صورت وجود)"
          value={notes}
          onChangeText={setNotes}
          placeholder="توضیحی دربارهٔ این واریز — نزد حسابدار ارسال می‌شود"
          multiline
        />

        <ThemedText type="small" themeColor="textSecondary">
          برای واریزِ «اعلامی» بدون فیش، فیلدهای سند را خالی بگذارید. پرداخت در چند نوبت در ماه مانعی ندارد — جمع واریزی‌های
          ماه مبناست.
        </ThemedText>

        {canEdit ? (
        <View style={{ gap: Spacing.one }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            وضعیت تأیید
          </ThemedText>
          <View style={styles.methodRow}>
            {(
              [
                { key: 'pending', label: 'در حال بررسی' },
                { key: 'confirmed', label: 'تأییدشده (روی موجودی صندوق)' },
              ] as { key: PaymentReview; label: string }[]
            ).map((r) => {
              const active = review === r.key;
              return (
                <Pressable
                  key={r.key}
                  accessibilityRole="button"
                  onPress={() => setReview(r.key)}
                  style={[
                    styles.methodPill,
                    {
                      backgroundColor: active ? theme.primary : theme.backgroundElement,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}>
                  <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.textSecondary }}>
                    {r.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>
        ) : null}

        <View style={styles.formActions}>
          <AppButton label="ثبت واریز" onPress={handleSubmit} style={{ flex: 1 }} />
          <AppButton label="پاک کردن فرم" variant="ghost" onPress={resetForm} style={{ flex: 1 }} />
        </View>
      </Card>
      ) : null}

      {/* فهرست واریزهای عضو */}
      <SectionTitle
        right={
          <ThemedText type="small" themeColor="textSecondary">
            تأییدشده: <Money value={totalConfirmed} />{'\n'}در انتظار: <Money value={totalPending} />
          </ThemedText>
        }>
        واریزهای ثبت‌شده ({formatNumber(payments.length)})
      </SectionTitle>
      {payments.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          هنوز واریزی برای این عضو ثبت نشده است.
        </ThemedText>
      ) : (
        <View style={{ gap: Spacing.two }}>
          {paymentGroups.map((g) => (
            <Card key={g.key} style={styles.paymentRow}>
              <View style={{ gap: 2, alignItems: 'flex-end', width: '100%' }}>
                <View style={styles.rowTop}>
                  <ThemedText type="smallBold">
                    {JALALI_MONTHS[g.month - 1]} {toFaDigits(g.year)}
                  </ThemedText>
                  <Pill label={REVIEW_META[g.status].label} tone={REVIEW_META[g.status].tone} />
                  {g.payments.length > 1 ? <Pill label={`${toFaDigits(g.payments.length)} نوبت`} tone="neutral" /> : null}
                  {g.announced ? <Pill label="اعلامی" tone="warning" /> : null}
                  {g.late ? <Pill label="با تأخیر" tone="warning" /> : null}
                </View>
                <Money value={g.total} style={{ color: theme.primary, fontWeight: '700' }} />
                {g.lastDate ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {`${g.payments.length > 1 ? 'آخرین واریز' : 'واریز'} ${formatJalaliShort(g.lastDate)}`}
                  </ThemedText>
                ) : null}
              </View>
              {g.payments.map((p) => (
                <View
                  key={p.id}
                  style={{
                    width: '100%',
                    gap: 2,
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: theme.border,
                    paddingTop: Spacing.one,
                  }}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {g.payments.length > 1 ? `نوبت: ${formatNumber(p.amount)} ریال` : ''}
                    {g.payments.length > 1 && p.depositDate ? ` · واریز ${formatJalaliShort(p.depositDate)}` : ''}
                    {g.payments.length > 1 && p.trackingNumber ? ` · پیگیری ${p.trackingNumber}` : ''}
                    {g.payments.length === 1
                      ? `${p.depositDate ? `واریز ${formatJalaliShort(p.depositDate)}\n` : ''}${p.method ? `${PAYMENT_METHODS.find((m) => m.key === p.method)?.label}\n` : ''}${p.trackingNumber ? `پیگیری ${p.trackingNumber}` : ''}`
                      : ''}
                  </ThemedText>
                  {p.notes ? (
                    <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'right', width: '100%' }}>
                      توضیحات: {p.notes}
                    </ThemedText>
                  ) : null}
                  {p.receiptImage ? (
                    <Image source={{ uri: p.receiptImage }} style={styles.receiptThumbSmall} resizeMode="cover" />
                  ) : null}
                  {editId === p.id ? (
                    <View style={{ gap: Spacing.one, width: '100%' }}>
                      <AmountField label="مبلغ (ریال)" value={editAmountText} onChangeText={setEditAmountText} />
                      <JalaliDatePicker label="تاریخ واریز" value={editDate} onChange={setEditDate} />
                      <TextField label="شمارهٔ پیگیری" value={editTracking} onChangeText={setEditTracking} placeholder="اختیاری" />
                      <TextField label="توضیحات" value={editNotes} onChangeText={setEditNotes} multiline />
                      <View style={styles.reviewActions}>
                        <AppButton label="ذخیرهٔ ویرایش" onPress={handleUpdatePayment} style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }} />
                        <AppButton label="انصراف" variant="ghost" onPress={() => setEditId(null)} style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }} />
                      </View>
                    </View>
                  ) : null}
                  <View style={styles.reviewActions}>
                    {editId !== p.id && canEdit ? (
                      <AppButton
                        label="✏️ ویرایش"
                        variant="ghost"
                        onPress={() => openEditPayment(p)}
                        style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
                      />
                    ) : null}
                    {p.review === 'pending' && canApprove ? (
                      <>
                        <AppButton
                          label="✓ تأیید شد"
                          onPress={() => setPaymentReview(p.id, 'confirmed')}
                          style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
                        />
                        <AppButton
                          label="برگشت"
                          variant="ghost"
                          onPress={() => setPaymentReview(p.id, 'rejected')}
                          style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
                        />
                      </>
                    ) : null}
                    {canEdit ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="حذف واریز"
                        hitSlop={8}
                        onPress={() =>
                          confirmDialog('حذف واریز', `واریز ${formatRial(p.amount)} (${JALALI_MONTHS[p.month - 1]} ${toFaDigits(p.year)}) حذف شود؟`, () =>
                            deletePayment(p.id),
                          )
                        }>
                        <ThemedText type="smallBold" style={{ color: theme.danger }}>
                          ✕ حذف
                        </ThemedText>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ))}
            </Card>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  methodRow: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
  },
  methodPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
  },
  receiptRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.three,
  },
  receiptThumb: {
    width: 72,
    height: 72,
    borderRadius: 8,
  },
  receiptThumbSmall: {
    width: 48,
    height: 48,
    borderRadius: 6,
  },
  paymentRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  rowTop: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  dueRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
  },
  reviewActions: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  formActions: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
  },
});

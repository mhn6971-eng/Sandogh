/**
 * صفحهٔ «ثبت واریز ماهانه» — فرم ثبت + فهرست واریزها.
 *
 * یک عضو می‌تواند برای یک ماه چند واریز جداگانه داشته باشد.
 * واریز بدون فیش/سند «اعلامی» نمایش داده می‌شود.
 */

import * as ImagePicker from 'expo-image-picker';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { MemberPicker } from '@/shared/components/member-picker';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Pill, SectionTitle, TextField } from '@/shared/components/ui';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { ERA_START } from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { PAYMENT_METHODS, isAnnounced, type PaymentMethod } from '@/shared/domain/types';
import { useTheme } from '@/theme/use-theme';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatNumber, formatRial, parseAmount } from '@/shared/utils/format';
import { JALALI_MONTHS, formatJalaliShort, type ISODate } from '@/shared/utils/jalali';

const MAX_IMAGE_CHARS = 1_500_000;

export default function PaymentsScreen() {
  const { data, addPayment, deletePayment } = useApp();
  const theme = useTheme();

  // فرم
  const [memberId, setMemberId] = useState<string | null>(null);
  const [year, setYear] = useState<number>(ERA_START.year);
  const [month, setMonth] = useState<number>(ERA_START.month);
  const [amountText, setAmountText] = useState('');
  const [depositDate, setDepositDate] = useState<ISODate | null>(null);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [tracking, setTracking] = useState('');
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ member?: string; amount?: string }>({});

  // فهرست
  const [query, setQuery] = useState('');

  const memberName = (id: string) => data.members.find((m) => m.id === id)?.fullName ?? '—';

  const listed = useMemo(() => {
    const q = query.trim();
    return [...data.payments]
      .sort((a, b) => (a.year === b.year ? b.month - a.month : b.year - a.year))
      .filter((p) => {
        if (!q) return true;
        const name = memberName(p.memberId);
        return name.includes(q) || p.memberId.toLowerCase().includes(q.toLowerCase());
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.payments, data.members, query]);

  const listedTotal = listed.reduce((s, p) => s + p.amount, 0);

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
    setErrors({});
  };

  const handleSubmit = () => {
    const amount = parseAmount(amountText);
    const nextErrors: typeof errors = {};
    if (!memberId) nextErrors.member = 'یک عضو انتخاب کنید.';
    if (amount === null) nextErrors.amount = 'مبلغ ریالی معتبر وارد کنید.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const result = addPayment({
      memberId: memberId!,
      year,
      month,
      amount: amount!,
      depositDate,
      method,
      trackingNumber: tracking.trim() || null,
      receiptImage,
    });

    if (!result.ok) {
      alertDialog('ثبت نشد', result.error);
      return;
    }

    const announced = !receiptImage && !tracking.trim() && !depositDate;
    const label = announced ? 'اعلامی' : 'دارای سند';
    alertDialog('ثبت شد', `واریز ${memberName(memberId!)} برای ${JALALI_MONTHS[month - 1]} ${year} (${label}) ثبت شد.`);
    resetForm();
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="subtitle">ثبت واریز ماهانه</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              پرداخت بیرون از اپ انجام می‌شود؛ این‌جا فقط ثبت می‌شود
            </ThemedText>
          </View>
        </View>

        {/* فرم */}
        <Card style={{ gap: Spacing.three }}>
          <SectionTitle>واریز جدید</SectionTitle>
          <MemberPicker members={data.members} selectedId={memberId} onSelect={setMemberId} />
          {errors.member ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {errors.member}
            </ThemedText>
          ) : null}

          <ThemedText type="smallBold" themeColor="textSecondary">
            ماه و سال مربوط
          </ThemedText>
          <MonthYearPicker year={year} month={month} onChange={(y, m) => { setYear(y); setMonth(m); }} />

          <TextField
            label="مبلغ ریالی *"
            value={amountText}
            onChangeText={(t) => {
              setAmountText(t);
              if (errors.amount) setErrors({});
            }}
            keyboardType="numeric"
            placeholder="مثلاً ۴۰,۰۰۰,۰۰۰"
            error={errors.amount ?? null}
            hint={
              memberId
                ? `مبلغ مقرر این ماه عضو: ${formatRial((data.members.find((m) => m.id === memberId)?.shares ?? 0) * data.settings.monthlyRatePerShare)}`
                : undefined
            }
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

          <TextField
            label="شمارهٔ پیگیری (در صورت داشتن سند)"
            value={tracking}
            onChangeText={setTracking}
            placeholder="اختیاری"
          />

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

          <View style={[styles.noteBox, { backgroundColor: theme.backgroundSelected }]}>
            <ThemedText type="small" themeColor="textSecondary">
              برای واریزِ «اعلامی» بدون فیش، فیلدهای سند (تاریخ، روش، شمارهٔ پیگیری و عکس) را خالی بگذارید.
            </ThemedText>
          </View>

          <AppButton label="ثبت واریز" onPress={handleSubmit} />
          <AppButton label="پاک کردن فرم" variant="ghost" onPress={resetForm} />
        </Card>

        {/* فهرست */}
        <SectionTitle right={<ThemedText type="small" themeColor="textSecondary">جمع نمایش‌داده‌شده: {formatRial(listedTotal)}</ThemedText>}>
          فهرست واریزها
        </SectionTitle>
        <TextField label="جستجو" value={query} onChangeText={setQuery} placeholder="جستجوی نام عضو…" />

        {listed.length === 0 ? (
          <EmptyState title="واریزی ثبت نشده" message="اولین واریز را با فرم بالا ثبت کنید." />
        ) : (
          <View style={{ gap: Spacing.two }}>
            {listed.map((p) => (
              <Card key={p.id} style={styles.paymentRow}>
                <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
                  <View style={styles.rowTop}>
                    <ThemedText type="smallBold">{memberName(p.memberId)}</ThemedText>
                    <Pill label={isAnnounced(p) ? 'اعلامی' : 'دارای سند'} tone={isAnnounced(p) ? 'warning' : 'success'} />
                  </View>
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>
                    {formatRial(p.amount)}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {JALALI_MONTHS[p.month - 1]} {p.year}
                    {p.depositDate ? ` · واریز ${formatJalaliShort(p.depositDate)}` : ''}
                    {p.method ? ` · ${PAYMENT_METHODS.find((m) => m.key === p.method)?.label}` : ''}
                    {p.trackingNumber ? ` · پیگیری ${p.trackingNumber}` : ''}
                  </ThemedText>
                  {p.receiptImage ? (
                    <Image source={{ uri: p.receiptImage }} style={styles.receiptThumbSmall} resizeMode="cover" />
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="حذف واریز"
                  hitSlop={8}
                  onPress={() =>
                    confirmDialog('حذف واریز', `واریز ${formatRial(p.amount)} (${memberName(p.memberId)}) حذف شود؟`, () =>
                      deletePayment(p.id),
                    )
                  }>
                  <ThemedText type="smallBold" style={{ color: theme.danger }}>
                    ✕
                  </ThemedText>
                </Pressable>
              </Card>
            ))}
          </View>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          جمع کل واریزی‌های ثبت‌شده: {formatRial(data.payments.reduce((s, p) => s + p.amount, 0))} · تعداد {formatNumber(data.payments.length)} رکورد
        </ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.three,
  },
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
  noteBox: {
    borderRadius: 12,
    padding: Spacing.two + 4,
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
    gap: Spacing.two,
  },
});

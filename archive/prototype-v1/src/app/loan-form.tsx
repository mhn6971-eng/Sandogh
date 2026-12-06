/**
 * فرم ثبت وام جدید؛ جدول اقساط به‌صورت خودکار ساخته می‌شود.
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateField } from '@/components/date-field';
import { MemberPicker } from '@/components/member-picker';
import { ThemedText } from '@/components/themed-text';
import { AppButton, Card, ScreenHeader, TextField } from '@/components/ui';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { alertDialog } from '@/utils/dialog';
import { formatMoney, parseAmount, parseCount } from '@/utils/format';
import { formatJalaliShort, todayISO } from '@/utils/jalali';

export default function LoanFormScreen() {
  const params = useLocalSearchParams<{ memberId?: string }>();
  const presetMemberId = Array.isArray(params.memberId) ? params.memberId[0] : params.memberId;
  const { data, addLoan } = useApp();
  const theme = useTheme();
  const currency = data.settings.currency;

  const [memberId, setMemberId] = useState<string | null>(presetMemberId ?? null);
  const [amountText, setAmountText] = useState('');
  const [countText, setCountText] = useState('12');
  const [issuedAt, setIssuedAt] = useState(todayISO());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ member?: string; amount?: string; count?: string }>({});

  const amount = parseAmount(amountText);
  const count = parseCount(countText);
  const monthlyPreview = amount && count ? Math.floor(amount / count) : null;

  const handleSave = () => {
    const nextErrors: typeof errors = {};
    if (!memberId) nextErrors.member = 'یک عضو انتخاب کنید.';
    if (amount === null) nextErrors.amount = 'مبلغ معتبر وارد کنید.';
    if (count === null || count > 240) nextErrors.count = 'تعداد اقساط باید بین ۱ تا ۲۴۰ باشد.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !memberId || amount === null || count === null) {
      return;
    }

    if (data.members.length === 0) {
      alertDialog('عضوی نیست', 'ابتدا دست‌کم یک عضو ثبت کنید.');
      return;
    }

    const loan = addLoan({ memberId, amount, issuedAt, installmentCount: count, note: note.trim() });
    router.replace(`/loan/${loan.id}`);
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="وام جدید" subtitle="اقساط مساوی، بدون بهره" onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: BottomTabInset + Spacing.five }}
          keyboardShouldPersistTaps="handled">
          <Card style={{ gap: Spacing.three }}>
            <MemberPicker members={data.members} selectedId={memberId} onSelect={(id) => setMemberId(id || null)} />
            {errors.member ? (
              <ThemedText type="small" style={{ color: theme.danger }}>
                {errors.member}
              </ThemedText>
            ) : null}

            <TextField
              label="مبلغ وام *"
              value={amountText}
              onChangeText={(t) => {
                setAmountText(t);
                if (errors.amount) setErrors((e) => ({ ...e, amount: undefined }));
              }}
              placeholder="مثلاً ۱۰۰۰۰"
              keyboardType="numeric"
              error={errors.amount ?? null}
            />

            <TextField
              label="تعداد اقساط ماهانه *"
              value={countText}
              onChangeText={(t) => {
                setCountText(t);
                if (errors.count) setErrors((e) => ({ ...e, count: undefined }));
              }}
              placeholder="مثلاً ۱۲"
              keyboardType="numeric"
              error={errors.count ?? null}
            />

            <DateField label="تاریخ پرداخت وام" value={issuedAt} onChange={setIssuedAt} />

            <TextField label="یادداشت" value={note} onChangeText={setNote} placeholder="اختیاری" multiline numberOfLines={2} style={{ minHeight: 60 }} />

            {monthlyPreview !== null && count !== null ? (
              <View style={[styles.preview, { backgroundColor: theme.backgroundSelected }]}>
                <ThemedText type="small" themeColor="textSecondary">
                  پیش‌نمایش: {monthlyPreview > 0 ? formatMoney(monthlyPreview, currency) : '—'} ماهانه در {count} قسط
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  اولین سررسید: {formatJalaliShort(issuedAt)} + یک ماه شمسی
                </ThemedText>
              </View>
            ) : null}
          </Card>

          <AppButton label="ثبت وام و ساخت اقساط" onPress={handleSave} />
          <AppButton label="انصراف" variant="ghost" onPress={() => router.back()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  preview: {
    borderRadius: 12,
    padding: Spacing.three,
    gap: Spacing.one,
  },
});

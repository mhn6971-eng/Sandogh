/**
 * فرم ثبت سپرده (پرداخت عضو به صندوق).
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateField } from '@/components/date-field';
import { MemberPicker } from '@/components/member-picker';
import { ThemedText } from '@/components/themed-text';
import { AppButton, Card, ScreenHeader, TextField } from '@/components/ui';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { parseAmount } from '@/utils/format';
import { todayISO } from '@/utils/jalali';

export default function DepositFormScreen() {
  const params = useLocalSearchParams<{ memberId?: string }>();
  const presetMemberId = Array.isArray(params.memberId) ? params.memberId[0] : params.memberId;
  const { data, addDeposit } = useApp();
  const theme = useTheme();

  const [memberId, setMemberId] = useState<string | null>(presetMemberId ?? null);
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ member?: string; amount?: string }>({});

  const handleSave = () => {
    const amount = parseAmount(amountText);
    const nextErrors: typeof errors = {};
    if (!memberId) nextErrors.member = 'یک عضو انتخاب کنید.';
    if (amount === null) nextErrors.amount = 'مبلغ معتبر وارد کنید.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !memberId || amount === null) {
      return;
    }

    addDeposit({ memberId, amount, date, note: note.trim() });
    router.back();
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="ثبت سپرده" subtitle="پرداخت عضو به صندوق" onBack={() => router.back()} />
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
              label="مبلغ سپرده *"
              value={amountText}
              onChangeText={(t) => {
                setAmountText(t);
                if (errors.amount) setErrors((e) => ({ ...e, amount: undefined }));
              }}
              placeholder="مثلاً ۵۰۰"
              keyboardType="numeric"
              error={errors.amount ?? null}
            />

            <DateField label="تاریخ پرداخت" value={date} onChange={setDate} />

            <TextField label="یادداشت" value={note} onChangeText={setNote} placeholder="اختیاری" multiline numberOfLines={2} style={{ minHeight: 60 }} />
          </Card>

          <AppButton label="ثبت سپرده" onPress={handleSave} />
          <AppButton label="انصراف" variant="ghost" onPress={() => router.back()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});

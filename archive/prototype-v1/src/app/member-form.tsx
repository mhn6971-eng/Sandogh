/**
 * فرم افزودن/ویرایش عضو.
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateField } from '@/components/date-field';
import { AppButton, Card, ScreenHeader, TextField } from '@/components/ui';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { memberOf } from '@/domain/loan';
import { useApp } from '@/domain/store';
import { useTheme } from '@/hooks/use-theme';
import { todayISO } from '@/utils/jalali';

export default function MemberFormScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { data, addMember, updateMember } = useApp();
  const theme = useTheme();

  const existing = id ? memberOf(data, id) : undefined;
  const [fullName, setFullName] = useState(existing?.fullName ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [joinedAt, setJoinedAt] = useState(existing?.joinedAt ?? todayISO());
  const [note, setNote] = useState(existing?.note ?? '');
  const [nameError, setNameError] = useState<string | null>(null);

  const handleSave = () => {
    const name = fullName.trim();
    if (!name) {
      setNameError('نام عضو الزامی است.');
      return;
    }
    setNameError(null);
    const input = { fullName: name, phone: phone.trim(), joinedAt, note: note.trim() };
    if (existing) {
      updateMember(existing.id, input);
    } else {
      addMember(input);
    }
    router.back();
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title={existing ? 'ویرایش عضو' : 'عضو جدید'} onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: BottomTabInset + Spacing.five }}
          keyboardShouldPersistTaps="handled">
          <Card style={{ gap: Spacing.three }}>
            <TextField
              label="نام و نام خانوادگی *"
              value={fullName}
              onChangeText={(t) => {
                setFullName(t);
                if (nameError) setNameError(null);
              }}
              placeholder="مثلاً علی رضایی"
              error={nameError}
            />
            <TextField
              label="شمارهٔ تلفن"
              value={phone}
              onChangeText={setPhone}
              placeholder="۰۱۷۶ ۱۲۳۴۵۶۷"
              keyboardType="phone-pad"
            />
            <DateField label="تاریخ عضویت" value={joinedAt} onChange={setJoinedAt} />
            <TextField
              label="یادداشت"
              value={note}
              onChangeText={setNote}
              placeholder="اختیاری"
              multiline
              numberOfLines={3}
              style={{ minHeight: 72 }}
            />
          </Card>

          <AppButton label={existing ? 'ذخیرهٔ تغییرات' : 'ثبت عضو'} onPress={handleSave} />
          <AppButton label="انصراف" variant="ghost" onPress={() => router.back()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});

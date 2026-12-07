/**
 * تکمیل اجباری پروفایل عضو در اولین ورود:
 * شماره تماس، کد ملی، نام پدر → «تأیید و ثبت» → برای حسابدار و مدیر ثبت می‌شود.
 * بدون امکان رد شدن؛ تا تکمیل، ورود به بقیهٔ برنامه ممکن نیست.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, TextField } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { normalizeDigits } from '@/shared/utils/format';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

function validPhone(raw: string): boolean {
  const v = normalizeDigits(raw).replace(/[^\d]/g, '');
  return /^09\d{9}$/.test(v);
}

function validNationalId(raw: string): boolean {
  const v = normalizeDigits(raw).replace(/[^\d]/g, '');
  return v.length === 10;
}

export default function ProfileCompletionScreen() {
  const theme = useTheme();
  const { user } = useAuth();
  const { data, completeMemberProfile } = useApp();

  const member = data.members.find((m) => m.id === user?.memberId) ?? null;

  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [errors, setErrors] = useState<{ phone?: string; nationalId?: string; fatherName?: string }>({});

  const submit = () => {
    const next: typeof errors = {};
    if (!validPhone(phone)) next.phone = 'شمارهٔ تماس معتبر وارد کنید (مثال: ۰۹۱۲۱۲۳۴۵۶۷).';
    if (!validNationalId(nationalId)) next.nationalId = 'کد ملی باید ۱۰ رقم باشد.';
    if (fatherName.trim().length < 2) next.fatherName = 'نام پدر را وارد کنید.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    if (!member) return;

    completeMemberProfile(member.id, {
      phone: normalizeDigits(phone).replace(/[^\d]/g, ''),
      nationalId: normalizeDigits(nationalId).replace(/[^\d]/g, ''),
      fatherName: fatherName.trim(),
    });
    router.replace('/payments');
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="تکمیل اطلاعات حساب" subtitle="قبل از استفاده از برنامه باید این سه مورد را کامل کنید" />

        <Card style={{ gap: Spacing.two }}>
          <ThemedText type="small" themeColor="textSecondary">
            سلام {member?.fullName ?? 'عضو عزیز'} 👋 برای امنیت و پیگیری صندوق، لطفاً اطلاعات زیر را دقیق وارد کنید و «تأیید
            و ثبت» را بزنید. این اطلاعات برای حسابدار و مدیر صندوق ثبت می‌شود.
          </ThemedText>
          <TextField
            label="شمارهٔ تماس *"
            value={phone}
            onChangeText={(t) => {
              setPhone(t);
              if (errors.phone) setErrors((e) => ({ ...e, phone: undefined }));
            }}
            keyboardType="phone-pad"
            placeholder="مثال: ۰۹۱۲۱۲۳۴۵۶۷"
            error={errors.phone ?? null}
          />
          <TextField
            label="کد ملی *"
            value={nationalId}
            onChangeText={(t) => {
              setNationalId(t);
              if (errors.nationalId) setErrors((e) => ({ ...e, nationalId: undefined }));
            }}
            keyboardType="number-pad"
            placeholder="۱۰ رقم"
            error={errors.nationalId ?? null}
          />
          <TextField
            label="نام پدر *"
            value={fatherName}
            onChangeText={(t) => {
              setFatherName(t);
              if (errors.fatherName) setErrors((e) => ({ ...e, fatherName: undefined }));
            }}
            error={errors.fatherName ?? null}
          />

          <View style={{ marginTop: Spacing.two }}>
            <AppButton label="تأیید و ثبت ✓" onPress={submit} />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            بدون تکمیل این فرم، امکان استفاده از برنامه نیست.
          </ThemedText>
        </Card>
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
});

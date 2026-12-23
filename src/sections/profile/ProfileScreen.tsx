/**
 * «پروفایل» — اطلاعات شخصی (تکمیل برای عضو) + ایمیل بازیابی + تغییر رمز + خروج.
 */

import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle, TextField } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { ROLE_LABELS, useAuth } from '@/shared/domain/auth';
import { blockStandby, useApp } from '@/shared/domain/store';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { normalizeDigits } from '@/shared/utils/format';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const { data, updateMember, completeMemberProfile, setAccountEmail } = useApp();
  const theme = useTheme();

  const member = user?.memberId ? data.members.find((m) => m.id === user.memberId) : null;
  const account = user ? data.accounts.find((a) => a.username === user.username) : null;

  const [fullName, setFullName] = useState(member?.fullName ?? '');
  const [fatherName, setFatherName] = useState(member?.fatherName ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [nationalId, setNationalId] = useState(member?.nationalId ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [saved, setSaved] = useState(false);
  const edit = (fn: (t: string) => void) => (t: string) => {
    setSaved(false);
    fn(t);
  };

  const profileIncomplete = member ? !member.phone || !member.nationalId || !member.fatherName : false;

  const handleSaveProfile = () => {
    if (blockStandby()) return;
    const nid = nationalId.trim();
    if (nid && !/^\d{5,15}$/.test(normalizeDigits(nid))) {
      alertDialog('کد ملی نامعتبر', 'کد ملی باید فقط عدد باشد.');
      return;
    }
    if (member) {
      updateMember(member.id, {
        username: member.username,
        fullName: fullName.trim() || member.fullName,
        fatherName: fatherName.trim(),
        shares: member.shares,
        phone: phone.trim(),
        nationalId: nid,
        joinedAt: member.joinedAt,
        baseUntilAban: member.baseUntilAban,
      });
      // با پر شدن هر سه مورد، پروفایل «تکمیل‌شده» ثبت می‌شود (برای حسابدار/مدیر)
      if (phone.trim() && nid && fatherName.trim() && !member.profileCompletedAt) {
        completeMemberProfile(member.id, {
          phone: normalizeDigits(phone.trim()).replace(/[^\d]/g, ''),
          nationalId: normalizeDigits(nid).replace(/[^\d]/g, ''),
          fatherName: fatherName.trim(),
        });
      }
    }
    if (user) setAccountEmail(user.username, email);
    setSaved(true);
    alertDialog('ذخیره شد ✓', 'اطلاعات پروفایل شما ذخیره شد.');
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="پروفایل" subtitle={`${user?.username ?? ''} — ${user ? ROLE_LABELS[user.role] : ''}`}>
          <SyncButton />
        </ScreenHeader>

        {profileIncomplete ? (
          <Card style={{ gap: Spacing.two, borderWidth: 2, borderColor: theme.warning }}>
            <SectionTitle>تکمیل پروفایل</SectionTitle>
            <ThemedText type="small" themeColor="textSecondary">
              لطفاً اطلاعات خود را کامل کنید تا گزارش‌ها دقیق باشند.
            </ThemedText>
          </Card>
        ) : null}

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>اطلاعات شخصی</SectionTitle>
          <TextField label="نام و نام خانوادگی" value={fullName} onChangeText={edit(setFullName)} />
          <TextField label="نام پدر" value={fatherName} onChangeText={edit(setFatherName)} />
          <TextField label="شماره تماس" value={phone} onChangeText={edit(setPhone)} keyboardType="phone-pad" />
          <TextField label="کد ملی" value={nationalId} onChangeText={edit(setNationalId)} keyboardType="numeric" />
          <TextField label="ایمیل (برای بازیابی رمز)" value={email} onChangeText={edit(setEmail)} autoCapitalize="none" keyboardType="email-address" />
          <AppButton label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ اطلاعات'} variant="primary" disabled={saved} onPress={handleSaveProfile} />
        </Card>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>امنیت</SectionTitle>
          <View style={styles.row}>
            <AppButton label="تغییر رمز عبور" variant="secondary" onPress={() => router.push('/change-password')} style={{ flex: 1 }} />
            <AppButton
              label="خروج از حساب"
              variant="ghost"
              onPress={() =>
                confirmDialog('خروج', 'از حساب خود خارج می‌شوید؟', () => {
                  logout();
                  router.replace('/');
                })
              }
              style={{ flex: 1 }}
            />
          </View>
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
    paddingBottom: Spacing.six,
  },
  row: { flexDirection: 'row', gap: Spacing.two },
});

/**
 * «اساسنامه و آیین‌نامه‌های صندوق» — ۱۹ ماده + جدول تعهد اعضا (نام همهٔ اعضا)
 * + دکمهٔ پایان متن: «قبول دارم — مورد تأیید است».
 *
 * دو کاربرد:
 * - `gate` (دروازهٔ اولین باز شدن بعد از نصب): بدون نوار تب؛ فقط با تأیید بسته می‌شود.
 * - تب «اساسنامه» بعد از «پیام‌ها»: مرور آزاد؛ تأیید دوباره بی‌اثر است.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle, TableHead, ZebraRow } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import {
  STATUTE_ARTICLES,
  STATUTE_COMMITMENT,
  STATUTE_SUBTITLE,
  STATUTE_TITLE,
  approveStatute,
  isStatuteApproved,
} from '@/sections/statute/statute-data';
import { toFaDigits } from '@/shared/utils/format';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function StatuteScreen({ gate = false }: { gate?: boolean }) {
  const theme = useTheme();
  const { user } = useAuth();
  const { data } = useApp();
  const [approved, setApproved] = useState(() => (user ? isStatuteApproved(user.username) : false));
  const [savedFlash, setSavedFlash] = useState(false);

  // اعضای فعلی صندوق — نامشان داخل جدول تعهد اساسنامه فهرست می‌شود
  const active = data.members.filter((m) => m.status === 'active');
  const members = (active.length > 0 ? active : data.members)
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code));

  const onAccept = () => {
    if (!user) return;
    approveStatute(user.username);
    setApproved(true);
    if (gate) {
      // دروازهٔ اولین ورود: بعد از تأیید، وارد برنامه می‌شویم
      router.replace('/home');
      return;
    }
    setSavedFlash(true);
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title={STATUTE_TITLE}
          subtitle={
            gate
              ? `${STATUTE_SUBTITLE} — پیش از ورود به برنامه، متن را بخوانید و تأیید کنید`
              : STATUTE_SUBTITLE
          }
        />

        {STATUTE_ARTICLES.map((a) => (
          <Card key={a.n}>
            <ThemedText type="smallBold" style={{ color: theme.primary, marginBottom: Spacing.one }}>
              {`مادهٔ ${toFaDigits(a.n)} | ${a.title}`}
            </ThemedText>
            {a.body.map((p, i) => (
              <ThemedText
                key={i}
                style={{ lineHeight: 30, textAlign: 'justify', marginBottom: Spacing.one }}>
                {p}
              </ThemedText>
            ))}
          </Card>
        ))}

        {/* جدول تعهد و امضای اعضا — نام همهٔ اعضا داخل متن اساسنامه */}
        <Card>
          <SectionTitle>تعهد و امضای اعضا</SectionTitle>
          <ThemedText style={{ lineHeight: 30, textAlign: 'justify', marginBottom: Spacing.two }}>
            {STATUTE_COMMITMENT}
          </ThemedText>
          <TableHead cells={['ردیف', 'نام و نام خانوادگی', 'کد عضو']} widths={[1, 3, 1]} />
          {members.map((m, i) => (
            <ZebraRow key={m.id} index={i}>
              <View style={{ flex: 1 }}>
                <ThemedText type="small">{toFaDigits(i + 1)}</ThemedText>
              </View>
              <View style={{ flex: 3 }}>
                <ThemedText type="small">{m.fullName}</ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText type="small">{m.code}</ThemedText>
              </View>
            </ZebraRow>
          ))}
        </Card>

        {/* پایان متن: تأیید عضو */}
        <View style={styles.acceptBox}>
          <AppButton label="قبول دارم — مورد تأیید است" onPress={onAccept} />
          {approved ? (
            <ThemedText type="small" themeColor="success" style={{ textAlign: 'center' }}>
              {savedFlash ? '✓ ذخیره شد — مورد تأیید شماست' : '✓ قبلاً این اساسنامه را تأیید کرده‌اید'}
            </ThemedText>
          ) : null}
        </View>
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
  acceptBox: {
    gap: Spacing.two,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
});

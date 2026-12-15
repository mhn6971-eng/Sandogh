/**
 * «اساسنامه و آیین‌نامه‌های صندوق» — متن ماده‌ها + جدول تعهد (نام خودِ شخص)
 * + دکمهٔ پایان متن: «قبول دارم — مورد تأیید است».
 *
 * کاربردها:
 * - `gate` (دروازهٔ اولین باز شدن بعد از نصب — فقط اعضا): بدون نوار تب؛ فقط با تأیید بسته می‌شود.
 * - تب «اساسنامه» (فقط اعضا): مرور آزاد؛ تأیید دوباره بی‌اثر است.
 * - حسابدار: از «تنظیمات» ← «📜 اساسنامه» با دکمهٔ «✏️ ویرایش» متن را عوض می‌کند
 *   (ذخیره در دادهٔ برنامه → با همگام‌سازی روی همهٔ دستگاه‌ها می‌نشیند).
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle, TableHead, TextField, ZebraRow } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import {
  STATUTE_COMMITMENT,
  STATUTE_SUBTITLE,
  STATUTE_TITLE,
  approveStatute,
  getStatuteArticles,
  isStatuteApproved,
  statuteFromDraft,
  statuteToDraft,
  type StatuteDraft,
} from '@/sections/statute/statute-data';
import { toFaDigits } from '@/shared/utils/format';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function StatuteScreen({ gate = false }: { gate?: boolean }) {
  const theme = useTheme();
  const { user } = useAuth();
  const { data, updateSettings } = useApp();
  const [approved, setApproved] = useState(() => (user ? isStatuteApproved(user.username) : false));
  const [savedFlash, setSavedFlash] = useState(false);

  // ویرایش متن: فقط حسابدار (نه در حالت دروازه)
  const canEdit = !gate && user?.role === 'accountant';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<StatuteDraft[]>([]);

  const articles = getStatuteArticles(data.settings);

  // فقط نام خودِ شخص در جدول تعهد — هر حساب نام خودش را می‌بیند (نه همهٔ اعضا)
  const me = user?.memberId ? data.members.find((m) => m.id === user.memberId) ?? null : null;

  const startEdit = () => {
    setDraft(statuteToDraft(articles));
    setEditing(true);
  };
  const saveEdit = () => {
    updateSettings({ statuteArticles: statuteFromDraft(draft) });
    setEditing(false);
    setSavedFlash(true);
  };
  const patchDraft = (index: number, patch: Partial<StatuteDraft>) => {
    setDraft((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  };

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
          }>
          {canEdit ? (
            editing ? (
              <>
                <AppButton label="💾 ذخیره" onPress={saveEdit} />
                <AppButton label="انصراف" variant="ghost" onPress={() => setEditing(false)} />
              </>
            ) : (
              <AppButton label="✏️ ویرایش اساسنامه" variant="secondary" onPress={startEdit} />
            )
          ) : null}
        </ScreenHeader>

        {editing ? (
          draft.map((d, i) => (
            <Card key={i} style={{ gap: Spacing.two }}>
              <ThemedText type="smallBold" style={{ color: theme.primary }}>
                {`مادهٔ ${toFaDigits(d.n)}`}
              </ThemedText>
              <TextField
                label="عنوان ماده"
                value={d.title}
                onChangeText={(t) => patchDraft(i, { title: t })}
              />
              <TextField
                label="متن ماده (هر پاراگراف یک خط)"
                value={d.bodyText}
                onChangeText={(t) => patchDraft(i, { bodyText: t })}
                multiline
                numberOfLines={6}
              />
            </Card>
          ))
        ) : (
          articles.map((a) => (
            <Card key={a.n}>
              <ThemedText
                type="smallBold"
                style={{ color: a.highlight ? theme.danger : theme.primary, marginBottom: Spacing.one }}>
                {`مادهٔ ${toFaDigits(a.n)} | ${a.title}`}
              </ThemedText>
              {a.body.map((p, i) => {
                // آخرین پاراگراف ماده‌های مهم: جملهٔ تأیید اساسنامه (قرمز و پررنگ)
                const isConfirm = !!a.highlight && i === a.body.length - 1;
                return (
                  <ThemedText
                    key={i}
                    type={isConfirm ? 'smallBold' : 'default'}
                    style={{
                      lineHeight: 30,
                      textAlign: 'justify',
                      marginBottom: Spacing.one,
                      color: a.highlight ? theme.danger : undefined,
                    }}>
                    {p}
                  </ThemedText>
                );
              })}
            </Card>
          ))
        )}

        {/* جدول تعهد و امضای عضو — فقط نام خودِ شخص (هر حساب نام خودش را می‌بیند)؛ در حالت ویرایش پنهان */}
        {!editing ? (
        <Card>
          <SectionTitle>تعهد و امضای عضو</SectionTitle>
          <ThemedText style={{ lineHeight: 30, textAlign: 'justify', marginBottom: Spacing.two }}>
            {STATUTE_COMMITMENT}
          </ThemedText>
          <TableHead cells={['ردیف', 'نام و نام خانوادگی', 'کد عضو']} widths={[1, 3, 1]} />
          <ZebraRow index={0}>
            <View style={{ flex: 1 }}>
              <ThemedText type="small">{toFaDigits(1)}</ThemedText>
            </View>
            <View style={{ flex: 3 }}>
              <ThemedText type="small">{me?.fullName ?? user?.username ?? '—'}</ThemedText>
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText type="small">{me?.code ?? '—'}</ThemedText>
            </View>
          </ZebraRow>
        </Card>
        ) : null}

        {/* پایان متن: تأیید عضو */}
        {!editing ? (
          <View style={styles.acceptBox}>
            <AppButton label="قبول دارم — مورد تأیید است" onPress={onAccept} />
            {approved ? (
              <ThemedText type="small" themeColor="success" style={{ textAlign: 'center' }}>
                {savedFlash ? '✓ ذخیره شد — مورد تأیید شماست' : '✓ قبلاً این اساسنامه را تأیید کرده‌اید'}
              </ThemedText>
            ) : null}
          </View>
        ) : null}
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

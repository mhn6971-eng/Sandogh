/**
 * «تنظیمات» — فقط برای حسابدار (نقش «مدیر»).
 * توکن ربات بله و شناسهٔ کانال صندوق + دکمهٔ تست ارسال.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, SectionTitle, TextField } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { baleConfigured, sendBaleText } from '@/shared/utils/bale';
import { alertDialog } from '@/shared/utils/dialog';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function SettingsScreen() {
  const { data, setBaleSettings } = useApp();
  const { user } = useAuth();
  const theme = useTheme();

  const [token, setToken] = useState(data.settings.baleBotToken);
  const [channelId, setChannelId] = useState(data.settings.baleChannelId);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);

  if (user?.role !== 'manager') {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
        <ScreenHeader title="تنظیمات" subtitle="این بخش فقط برای حسابدار است">
          <SyncButton />
        </ScreenHeader>
        <EmptyState title="دسترسی محدود" message="تنظیمات فقط برای نسخهٔ حسابدار (مدیر) در دسترس است." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تنظیمات" subtitle="ارسال خروجی‌ها به کانال بلهٔ صندوق">
          <SyncButton />
        </ScreenHeader>

        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>بله (Bale)</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">
            توکن ربات و شناسهٔ کانال را از «@BotBale» بگیرید. با دکمهٔ «ارسال» کنار هر خروجی، PDF در همان کانال قرار می‌گیرد؛
            فیش‌های اعضا هم (همراه توضیحاتشان) برای شما ارسال می‌شود.
          </ThemedText>
          <TextField label="توکن ربات بله" value={token} onChangeText={(t) => { setToken(t); setSaved(false); }} placeholder="مثال: 123456789:ABCdef…" />
          <TextField label="شناسهٔ کانال بله" value={channelId} onChangeText={(t) => { setChannelId(t); setSaved(false); }} placeholder="@channel یا شناسهٔ عددی" />
          <View style={styles.actions}>
            <AppButton
              label={saved ? '✓ ذخیره شد' : 'ذخیرهٔ تنظیمات'}
              variant="primary"
              onPress={() => {
                setBaleSettings({ token, channelId });
                setSaved(true);
              }}
              style={{ flex: 1 }}
            />
            <AppButton
              label={testing ? 'در حال تست…' : 'تست ارسال'}
              variant="secondary"
              disabled={testing}
              onPress={async () => {
                setTesting(true);
                try {
                  const result = await sendBaleText({ token, channelId }, '✅ تست ارسال از صندوق شب‌زنده‌داران');
                  if (result.ok && result.confirmed) {
                    alertDialog('موفق ✓', 'پیام تست در کانال بله قرار گرفت.');
                  } else if (result.ok) {
                    alertDialog('ارسال شد', 'درخواست ارسال شد؛ اگر پیام در کانال نیامد، توکن/کانال را بررسی کنید.');
                  } else {
                    alertDialog('ناموفق', result.error ?? 'ارسال ممکن نشد.');
                  }
                } finally {
                  setTesting(false);
                }
              }}
              style={{ flex: 1 }}
            />
          </View>
          {baleConfigured({ token: data.settings.baleBotToken, channelId: data.settings.baleChannelId }) ? (
            <ThemedText type="small" themeColor="textSecondary">
              وضعیت فعلی: تنظیمات بله ذخیره شده است.
            </ThemedText>
          ) : (
            <ThemedText type="small" style={{ color: theme.warning }}>
              هنوز توکن/کانال ذخیره نشده است؛ ارسال‌ها غیرفعال‌اند.
            </ThemedText>
          )}
        </Card>

        <Card style={{ gap: Spacing.one }}>
          <SectionTitle>درباره</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">
            صندوق قرض‌الحسنه شب‌زنده‌داران — نسخهٔ حسابدار. داده‌ها روی همین دستگاه ذخیره می‌شوند؛ از صفحهٔ «اعضا» فایل
            پشتیبان بگیرید.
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
    paddingBottom: Spacing.six,
  },
  actions: { flexDirection: 'row-reverse', gap: Spacing.two },
});

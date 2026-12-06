/**
 * تنظیمات: نام صندوق، واحد پول، پشتیبان‌گیری و داده‌ها.
 */

import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AppButton, Card, ScreenHeader, TextField } from '@/components/ui';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useApp } from '@/domain/store';
import type { Currency } from '@/domain/types';
import { useTheme } from '@/hooks/use-theme';
import { alertDialog, confirmDialog } from '@/utils/dialog';
import { CURRENCY_NAMES } from '@/utils/format';

const CURRENCIES: Currency[] = ['EUR', 'TOMAN', 'AFN'];

export default function SettingsScreen() {
  const { data, updateSettings, importJSON, exportJSON, loadSample, resetAll } = useApp();
  const theme = useTheme();
  const [fundName, setFundName] = useState(data.settings.fundName);
  const [importText, setImportText] = useState('');

  const handleExport = async () => {
    try {
      await Clipboard.setStringAsync(exportJSON());
      alertDialog('پشتیبان کپی شد', 'متن پشتیبان در حافظهٔ کلیپ‌بورد قرار گرفت. آن را جایی امن نگه دارید.');
    } catch {
      alertDialog('خطا', 'دسترسی به کلیپ‌بورد ممکن نشد.');
    }
  };

  const handleImport = () => {
    const raw = importText.trim();
    if (!raw) {
      alertDialog('خالی است', 'متن پشتیبان را در کادر بالا بچسبانید.');
      return;
    }
    confirmDialog(
      'بازیابی پشتیبان',
      'دادهٔ فعلی جایگزین محتوای پشتیبان می‌شود. ادامه می‌دهید؟',
      () => {
        const ok = importJSON(raw);
        if (ok) {
          setImportText('');
          setFundName(data.settings.fundName);
          alertDialog('انجام شد', 'داده‌ها از پشتیبان بازیابی شدند.');
        } else {
          alertDialog('نامعتبر', 'متن پشتیبان معتبر نیست.');
        }
      },
      { confirmLabel: 'بازیابی' },
    );
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="تنظیمات" subtitle="مدیریت صندوق و داده‌ها" />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, paddingBottom: BottomTabInset + Spacing.five }}
        keyboardShouldPersistTaps="handled">
        {/* هویت صندوق */}
        <Card style={{ gap: Spacing.three }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            هویت صندوق
          </ThemedText>
          <TextField
            label="نام صندوق"
            value={fundName}
            onChangeText={setFundName}
            placeholder="مثلاً صندوق قرض‌الحسنهٔ خانواده"
          />
          <AppButton
            label="ذخیرهٔ نام"
            onPress={() => {
              const name = fundName.trim();
              if (!name) {
                alertDialog('نامعتبر', 'نام صندوق نمی‌تواند خالی باشد.');
                return;
              }
              updateSettings({ fundName: name });
              alertDialog('ذخیره شد', 'نام صندوق به‌روزرسانی شد.');
            }}
          />
        </Card>

        {/* واحد پول */}
        <Card style={{ gap: Spacing.three }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            واحد پول
          </ThemedText>
          <View style={styles.currencyRow}>
            {CURRENCIES.map((c) => {
              const active = data.settings.currency === c;
              return (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  onPress={() => updateSettings({ currency: c })}
                  style={[
                    styles.currencyPill,
                    {
                      backgroundColor: active ? theme.primary : theme.background,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}>
                  <ThemedText type="smallBold" style={{ color: active ? theme.onPrimary : theme.textSecondary }}>
                    {CURRENCY_NAMES[c]}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* پشتیبان‌گیری */}
        <Card style={{ gap: Spacing.three }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            پشتیبان‌گیری و بازیابی
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            داده‌ها فقط روی همین دستگاه ذخیره می‌شوند. برای جلوگیری از دست رفتن، هر چند وقت یک‌بار پشتیبان بگیرید.
          </ThemedText>
          <AppButton label="گرفتن پشتیبان (کپی در کلیپ‌بورد)" variant="secondary" onPress={handleExport} />
          <TextField
            label="بازیابی از پشتیبان"
            value={importText}
            onChangeText={setImportText}
            placeholder="متن پشتیبان را اینجا بچسبانید…"
            multiline
            numberOfLines={4}
            style={{ minHeight: 96 }}
          />
          <AppButton label="بازیابی داده‌ها" variant="secondary" onPress={handleImport} />
        </Card>

        {/* داده‌ها */}
        <Card style={{ gap: Spacing.three }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            داده‌ها
          </ThemedText>
          <AppButton
            label="بارگذاری دادهٔ نمونه"
            variant="secondary"
            onPress={() =>
              confirmDialog('دادهٔ نمونه', 'دادهٔ فعلی با چند عضو و وام نمونه جایگزین می‌شود. ادامه می‌دهید؟', loadSample, {
                confirmLabel: 'بارگذاری',
              })
            }
          />
          <AppButton
            label="پاک کردن همهٔ داده‌ها"
            variant="danger"
            onPress={() =>
              confirmDialog('پاک کردن همه چیز', 'همهٔ اعضا، سپرده‌ها و وام‌ها برای همیشه حذف می‌شوند. مطمئن هستید؟', resetAll, {
                confirmLabel: 'پاک کردن',
              })
            }
          />
        </Card>

        {/* درباره */}
        <Card style={{ gap: Spacing.one }}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            دربارهٔ برنامه
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            صندوق قرض‌الحسنه — نسخهٔ ۱٫۰٫۰
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            ساخته‌شده با Expo · ذخیره‌سازی محلی روی دستگاه
          </ThemedText>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  currencyRow: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
  },
  currencyPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.three,
    borderWidth: 1,
  },
});

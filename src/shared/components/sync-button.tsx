/**
 * دکمهٔ کوچک «بروزرسانی» — در همهٔ صفحات.
 * داده‌ها را با «برنامهٔ اصلی» همگام می‌کند: فعلاً بازخوانی از ذخیرهٔ دستگاه؛
 * در مرحلهٔ آنلاین با سرور (Supabase) همگام می‌شود.
 */

import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { useApp } from '@/shared/domain/store';
import { alertDialog } from '@/shared/utils/dialog';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export function SyncButton() {
  const { syncData } = useApp();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);

  const handlePress = async () => {
    if (busy) return;
    setBusy(true);
    await syncData();
    setBusy(false);
    alertDialog('بروزرسانی', 'داده‌های برنامه با نسخهٔ اصلی همگام شد.');
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="بروزرسانی و همگام‌سازی داده‌ها"
      onPress={handlePress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: theme.backgroundElement,
          borderColor: theme.border,
          opacity: pressed || busy ? 0.6 : 1,
        },
      ]}>
      <ThemedText type="smallBold" style={{ color: theme.primary }}>
        {busy ? '…' : '↻'} بروزرسانی
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: Radius.three,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one + 2,
  },
});

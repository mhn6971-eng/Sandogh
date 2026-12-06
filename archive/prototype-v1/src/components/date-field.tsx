/**
 * فیلد تاریخ شمسی؛ مقدار ذخیره‌شده تاریخ میلادی (ISO) است.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatJalaliShort, parseJalaliInput, todayISO, type ISODate } from '@/utils/jalali';

export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ISODate;
  onChange: (iso: ISODate) => void;
}) {
  const theme = useTheme();
  const [text, setText] = useState(() => formatJalaliShort(value));
  const [invalid, setInvalid] = useState(false);

  const handleChange = (t: string) => {
    setText(t);
    const iso = parseJalaliInput(t);
    if (iso) {
      setInvalid(false);
      onChange(iso);
    } else {
      setInvalid(true);
    }
  };

  const setToday = () => {
    const t = todayISO();
    setText(formatJalaliShort(t));
    setInvalid(false);
    onChange(t);
  };

  return (
    <View style={{ gap: Spacing.one }}>
      <View style={styles.labelRow}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {label}
        </ThemedText>
        <Pressable accessibilityRole="button" onPress={setToday} hitSlop={8}>
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            امروز
          </ThemedText>
        </Pressable>
      </View>
      <TextInput
        value={text}
        onChangeText={handleChange}
        placeholder="۱۴۰۵/۰۹/۱۵"
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: invalid ? theme.danger : theme.border,
            color: theme.text,
          },
        ]}
      />
      {invalid ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          تاریخ معتبر شمسی وارد کنید؛ مثال ۱۴۰۵/۰۹/۱۵
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  input: {
    borderWidth: 1,
    borderRadius: Radius.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    fontSize: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});

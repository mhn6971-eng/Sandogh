/**
 * فیلد انتخابی کشویی (Dropdown) — به‌جای نمایش همهٔ گزینه‌ها در صفحه.
 * با کلیک، لیست گزینه‌ها در صفحه‌ای جدا (Modal) باز می‌شود.
 */

import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton } from '@/shared/components/ui';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export interface SelectOption {
  key: string;
  label: string;
}

export function SelectField({
  label,
  value,
  options,
  onSelect,
  placeholder = 'انتخاب کنید…',
}: {
  label: string;
  value: string | null;
  options: SelectOption[];
  onSelect: (key: string) => void;
  placeholder?: string;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.key === value) ?? null;

  return (
    <View style={{ gap: Spacing.one }}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.field,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: theme.border,
            opacity: pressed ? 0.7 : 1,
          },
        ]}>
        <ThemedText type="smallBold" style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>
          {selected ? selected.label : placeholder}
        </ThemedText>
        <ThemedText type="smallBold" themeColor="textSecondary">
          ▾
        </ThemedText>
      </Pressable>

      <Modal visible={open} animationType="slide" transparent={false} onRequestClose={() => setOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <ThemedText type="subtitle" style={{ flex: 1 }}>
              {label}
            </ThemedText>
            <AppButton label="بستن ✕" variant="secondary" onPress={() => setOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {options.map((o) => {
              const isSelected = o.key === value;
              return (
                <Pressable
                  key={o.key}
                  accessibilityRole="button"
                  onPress={() => {
                    onSelect(o.key);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      backgroundColor: isSelected ? theme.backgroundSelected : theme.backgroundElement,
                      borderColor: isSelected ? theme.primary : theme.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {o.label}
                  </ThemedText>
                  {isSelected ? (
                    <ThemedText type="smallBold" style={{ color: theme.primary }}>
                      ✓
                    </ThemedText>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 46,
  },
  modal: { flex: 1 },
  modalHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  modalContent: { padding: Spacing.three, paddingTop: 0, gap: Spacing.two },
  option: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    minHeight: 46,
  },
});

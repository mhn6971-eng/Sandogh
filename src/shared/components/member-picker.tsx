/**
 * انتخاب عضو با جستجوی نام.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { Card, Pill } from '@/shared/components/ui';
import { Radius, Spacing } from '@/theme/theme';
import type { Member } from '@/shared/domain/types';
import { useTheme } from '@/theme/use-theme';

export function MemberPicker({
  members,
  selectedId,
  onSelect,
  label = 'عضو',
}: {
  members: Member[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  label?: string;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');

  const selected = members.find((m) => m.id === selectedId) ?? null;

  const filtered = members.filter((m) => {
    const q = query.trim();
    if (!q) return true;
    return m.fullName.includes(q) || m.code.toLowerCase().includes(q.toLowerCase());
  });

  if (selected) {
    return (
      <View style={{ gap: Spacing.one }}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {label}
        </ThemedText>
        <Card style={styles.selectedRow}>
          <Pill label="انتخاب‌شده" tone="primary" />
          <ThemedText type="smallBold" style={{ flex: 1 }}>
            {selected.fullName}
          </ThemedText>
          <Pressable accessibilityRole="button" onPress={() => onSelect('')} hitSlop={8} style={styles.clearButton}>
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              ✕
            </ThemedText>
          </Pressable>
        </Card>
      </View>
    );
  }

  return (
    <View style={{ gap: Spacing.one }}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="جستجوی نام یا کد عضو…"
        placeholderTextColor={theme.textSecondary}
        style={[styles.search, { backgroundColor: theme.backgroundElement, borderColor: theme.border, color: theme.text }]}
      />
      {filtered.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          عضوی پیدا نشد.
        </ThemedText>
      ) : (
        filtered.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            onPress={() => {
              onSelect(m.id);
              setQuery('');
            }}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}>
            <ThemedText type="smallBold" style={{ flex: 1 }}>
              {m.fullName}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {m.code}
            </ThemedText>
          </Pressable>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    borderWidth: 1,
    borderRadius: Radius.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    fontSize: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
  },
  selectedRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
  },
  clearButton: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
});

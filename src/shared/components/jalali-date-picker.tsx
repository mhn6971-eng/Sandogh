/**
 * انتخابگر تاریخ شمسی (تقویم فارسی) — برای هر جایی که تاریخ لازم است.
 */

import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton } from '@/shared/components/ui';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';
import { formatNumber, toFaDigits } from '@/shared/utils/format';
import {
  JALALI_MONTHS,
  WEEKDAYS_SAT_START,
  formatJalaliShort,
  isoToJalali,
  jalaliMonthDays,
  jalaliToISO,
  persianWeekdayIndex,
  todayISO,
  type ISODate,
} from '@/shared/utils/jalali';

export function JalaliDatePicker({
  label,
  value,
  onChange,
  optional = true,
}: {
  label: string;
  value: ISODate | null;
  onChange: (iso: ISODate | null) => void;
  optional?: boolean;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => isoToJalali(value ?? todayISO()));

  const firstDayISO = jalaliToISO({ jy: cursor.jy, jm: cursor.jm, jd: 1 });
  const offset = persianWeekdayIndex(firstDayISO);
  const daysInMonth = jalaliMonthDays(cursor.jy, cursor.jm);

  const goMonth = (delta: number) => {
    let m = cursor.jm + delta;
    let y = cursor.jy;
    if (m > 12) {
      m = 1;
      y += 1;
    } else if (m < 1) {
      m = 12;
      y -= 1;
    }
    setCursor({ jy: y, jm: m, jd: 1 });
  };

  const pickDay = (day: number) => {
    onChange(jalaliToISO({ jy: cursor.jy, jm: cursor.jm, jd: day }));
    setOpen(false);
  };

  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];

  return (
    <View style={{ gap: Spacing.one }}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setCursor(isoToJalali(value ?? todayISO()));
          setOpen(true);
        }}
        style={({ pressed }) => [
          styles.field,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.8 : 1 },
        ]}>
        <ThemedText style={{ color: value ? theme.text : theme.textSecondary }}>
          {value ? formatJalaliShort(value) : 'انتخاب تاریخ'}
        </ThemedText>
        <ThemedText style={{ color: theme.primary }}>🗓</ThemedText>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]} onPress={() => {}}>
            {/* سر تقویم */}
            <View style={styles.sheetHeader}>
              <Pressable accessibilityRole="button" onPress={() => goMonth(1)} hitSlop={10} style={styles.navButton}>
                <ThemedText type="smallBold" style={{ color: theme.primary }}>
                  ›
                </ThemedText>
              </Pressable>
              <ThemedText type="smallBold">
                {JALALI_MONTHS[cursor.jm - 1]} {toFaDigits(cursor.jy)}
              </ThemedText>
              <Pressable accessibilityRole="button" onPress={() => goMonth(-1)} hitSlop={10} style={styles.navButton}>
                <ThemedText type="smallBold" style={{ color: theme.primary }}>
                  ‹
                </ThemedText>
              </Pressable>
            </View>

            {/* نام روزها */}
            <View style={styles.weekRow}>
              {WEEKDAYS_SAT_START.map((d) => (
                <View key={d} style={styles.dayCell}>
                  <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
                    {d.slice(0, 1)}
                  </ThemedText>
                </View>
              ))}
            </View>

            {/* روزها */}
            <View style={styles.daysGrid}>
              {cells.map((day, i) => {
                if (day === null) return <View key={`e${i}`} style={styles.dayCell} />;
                const iso = jalaliToISO({ jy: cursor.jy, jm: cursor.jm, jd: day });
                const selected = value === iso;
                const isToday = iso === todayISO();
                return (
                  <Pressable
                    key={iso}
                    accessibilityRole="button"
                    onPress={() => pickDay(day)}
                    style={[
                      styles.dayCell,
                      styles.dayButton,
                      selected && { backgroundColor: theme.primary },
                      !selected && isToday && { borderColor: theme.primary, borderWidth: 1 },
                    ]}>
                    <ThemedText
                      type="smallBold"
                      style={{ textAlign: 'center', color: selected ? theme.onPrimary : theme.text }}>
                      {toFaDigits(day)}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            {/* دکمه‌ها */}
            <View style={styles.sheetActions}>
              <AppButton
                label="امروز"
                variant="secondary"
                onPress={() => {
                  onChange(todayISO());
                  setOpen(false);
                }}
                style={styles.sheetButton}
              />
              {optional ? (
                <AppButton
                  label="پاک کردن"
                  variant="ghost"
                  onPress={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                  style={styles.sheetButton}
                />
              ) : null}
              <AppButton label="بستن" variant="ghost" onPress={() => setOpen(false)} style={styles.sheetButton} />
            </View>
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
              {formatNumber(daysInMonth)} روز در ماه
            </ThemedText>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: Radius.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.three,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    borderRadius: Radius.four,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  sheetHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.two,
  },
  navButton: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  weekRow: {
    flexDirection: 'row-reverse',
  },
  daysGrid: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.one,
  },
  dayButton: {
    borderRadius: Radius.two,
    paddingVertical: Spacing.two,
  },
  sheetActions: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  sheetButton: {
    flex: 1,
    paddingVertical: Spacing.two,
  },
});

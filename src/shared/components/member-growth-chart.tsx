/**
 * نمودار «سود و موجودی» عضو — بدون کتابخانه، سازگار با وب/موبایل.
 * خط بالا = موجودی (جمع واریزی + سود تعلق‌گرفته) با برچسب مبلغ هر ماه؛
 * میله‌های پایین = سود ماهانه (مقیاس جدا) با برچسب مبلغ هر ماه.
 * برچسب‌ها به «میلیون تومان» مخفف شده‌اند (واحد کنار نمودار نوشته می‌شود).
 * ماه‌ها راست‌به‌چپ: ماه اول (آذر ۱۴۰۵) در راست‌ترین ستون.
 */

import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import type { MemberGrowthPoint } from '@/shared/domain/charts';
import { toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const LINE_H = 150;
const BAR_H = 48;
/** فضای بالای هر پنل برای برچسب مبلغ‌ها — برچسب هرگز از کادر بیرون نمی‌زند */
const PAD_T_LINE = 34;
const PAD_T_BAR = 14;
const AXIS_H = 38;
const PAD_R = 52;
const PAD_L = 8;

/** مبلغ مخفف به میلیون تومان — مثال: ۵۱ یا ۵۱٫۵ */
function tomanM(v: number): string {
  const rounded = Math.round(v / 10_000_000 * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return toFaDigits(text).replace('.', '٫');
}

export function MemberGrowthChart({ points }: { points: MemberGrowthPoint[] }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const n = points.length;
  const maxB = Math.max(1, ...points.map((p) => p.balance));
  const maxP = Math.max(1, ...points.map((p) => p.profit));
  const plotW = Math.max(80, width - PAD_R - PAD_L);
  const colW = plotW / Math.max(1, n);
  const xAt = (i: number) => width - PAD_R - (i + 0.5) * colW;
  const yAt = (v: number) => PAD_T_LINE + (LINE_H - PAD_T_LINE) * (1 - v / maxB);
  const barTop = (v: number) => LINE_H + PAD_T_BAR + (BAR_H - PAD_T_BAR) * (1 - v / maxP);
  const barW = Math.min(16, Math.max(6, colW * 0.42));
  const stagger = colW < 30;

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {width > 0 && n > 0 ? (
        <>
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: theme.primary }]} />
              <ThemedText type="small">موجودی = واریزی + سود تعلق‌گرفته</ThemedText>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.square, { backgroundColor: theme.success }]} />
              <ThemedText type="small">سود ماهانه</ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              مبالغ به میلیون تومان
            </ThemedText>
          </View>

          <View style={{ height: LINE_H + BAR_H + AXIS_H, overflow: 'visible' }}>
            {/* خطوط راهنمای افقی + برچسب محور عمودی (راست) */}
            {(
              [
                { y: yAt(maxB), label: tomanM(maxB) },
                { y: yAt(maxB / 2), label: tomanM(maxB / 2) },
                { y: LINE_H, label: '۰' },
              ] as const
            ).map((g) => (
              <View key={g.y}>
                <View
                  style={{
                    position: 'absolute',
                    left: PAD_L,
                    width: plotW,
                    top: g.y,
                    height: 1,
                    backgroundColor: theme.border,
                  }}
                />
                <View
                  style={{
                    position: 'absolute',
                    left: width - PAD_R + 4,
                    width: PAD_R - 8,
                    top: g.y - 7,
                    alignItems: 'center',
                  }}
                >
                  <ThemedText type="small" themeColor="textSecondary" style={styles.tiny}>
                    {g.label}
                  </ThemedText>
                </View>
              </View>
            ))}

            {/* میله‌های سود ماهانه (مقیاس جدا) */}
            {points.map((p, i) => {
              const zero = p.profit <= 0;
              const top = zero ? LINE_H + BAR_H - 2 : barTop(p.profit);
              return (
                <View key={`bar-${i}`}>
                  <View
                    style={{
                      position: 'absolute',
                      left: xAt(i) - barW / 2,
                      top,
                      width: barW,
                      height: Math.max(2, LINE_H + BAR_H - top),
                      borderRadius: 3,
                      backgroundColor: zero ? theme.danger : theme.success,
                      opacity: zero ? 0.55 : 0.8,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: Math.min(Math.max(xAt(i) - 22, 0), width - 44),
                      width: 44,
                      top: top - 12,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText type="smallBold" style={[styles.tiny, { color: zero ? theme.danger : theme.success }]}>
                      {tomanM(p.profit)}
                    </ThemedText>
                  </View>
                </View>
              );
            })}

            {/* خط موجودی — پاره‌خط بین نقاط */}
            {points.map((p, i) => {
              if (i === 0) return null;
              const x1 = xAt(i - 1);
              const y1 = yAt(points[i - 1].balance);
              const x2 = xAt(i);
              const y2 = yAt(p.balance);
              const dx = x2 - x1;
              const dy = y2 - y1;
              const len = Math.sqrt(dx * dx + dy * dy);
              const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
              return (
                <View
                  key={`seg-${i}`}
                  style={{
                    position: 'absolute',
                    left: (x1 + x2) / 2 - len / 2,
                    top: (y1 + y2) / 2 - 1.5,
                    width: len,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: theme.primary,
                    transform: [{ rotate: `${angle}deg` }],
                  }}
                />
              );
            })}

            {/* نقاط موجودی + برچسب مبلغ هر ماه */}
            {points.map((p, i) => {
              const x = xAt(i);
              const y = yAt(p.balance);
              const labelTop = stagger && i % 2 === 1 ? y - 31 : y - 18;
              return (
                <View key={`pt-${i}`}>
                  <View
                    style={{
                      position: 'absolute',
                      left: x - 5,
                      top: y - 5,
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: theme.primary,
                      borderWidth: 2,
                      borderColor: theme.background,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: Math.min(Math.max(x - 24, 0), width - 48),
                      width: 48,
                      top: labelTop,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText type="smallBold" style={[styles.tiny, { color: theme.primary }]}>
                      {tomanM(p.balance)}
                    </ThemedText>
                  </View>
                </View>
              );
            })}

            {/* برچسب ماه‌ها (راست‌به‌چپ، مورب) */}
            {points.map((p, i) => (
              <View
                key={`ax-${i}`}
                style={{
                  position: 'absolute',
                  left: xAt(i) - colW / 2,
                  width: colW,
                  top: LINE_H + BAR_H + 6,
                  height: AXIS_H - 6,
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  overflow: 'visible',
                }}
              >
                <View style={{ transform: [{ rotate: '-52deg' }] }}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.tiny} numberOfLines={1}>
                    {JALALI_MONTHS[p.month - 1]}
                  </ThemedText>
                </View>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', minHeight: 40 },
  legend: {
    width: '100%',
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.one,
  },
  legendItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  square: { width: 10, height: 10, borderRadius: 2 },
  tiny: { fontSize: 9, lineHeight: 12 },
});

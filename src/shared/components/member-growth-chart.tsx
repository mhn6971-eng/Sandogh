/**
 * نمودار خطی «سود و موجودی» عضو — بدون کتابخانه، سازگار با وب/موبایل.
 * دو خط: «موجودی» (جمع واریزی + سود تعلق‌گرفته) و «سود ماهانه» — مقیاس مشترک و صادقانه.
 * مبلغ هر ماه روی نقاط نوشته شده (برچسب‌ها به «میلیون تومان» — واحد کنار نمودار).
 * ماه‌ها راست‌به‌چپ: ماه اول (آذر ۱۴۰۵) در راست‌ترین نقطه.
 */

import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import type { MemberGrowthPoint } from '@/shared/domain/charts';
import { toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const LINE_H = 170;
const AXIS_H = 38;
const PAD_R = 52;
const PAD_L = 8;
/** فضای بالای نمودار برای برچسب مبلغ‌ها — برچسب هرگز از کادر بیرون نمی‌زند */
const PAD_T = 36;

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
  // مقیاس مشترک و صادقانه برای هر دو خط
  const maxV = Math.max(1, ...points.map((p) => p.balance), ...points.map((p) => p.profit));
  const plotW = Math.max(80, width - PAD_R - PAD_L);
  const colW = plotW / Math.max(1, n);
  const xAt = (i: number) => width - PAD_R - (i + 0.5) * colW;
  const yAt = (v: number) => PAD_T + (LINE_H - PAD_T) * (1 - v / maxV);
  const stagger = colW < 30;

  const renderLine = (color: string, thick: number, pick: (p: MemberGrowthPoint) => number) =>
    points.map((p, i) => {
      if (i === 0) return null;
      const x1 = xAt(i - 1);
      const y1 = yAt(pick(points[i - 1]));
      const x2 = xAt(i);
      const y2 = yAt(pick(p));
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      return (
        <View
          key={`seg-${color}-${i}`}
          style={{
            position: 'absolute',
            left: (x1 + x2) / 2 - len / 2,
            top: (y1 + y2) / 2 - thick / 2,
            width: len,
            height: thick,
            borderRadius: thick,
            backgroundColor: color,
            transform: [{ rotate: `${angle}deg` }],
          }}
        />
      );
    });

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {width > 0 && n > 0 ? (
        <>
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.lineSample, { backgroundColor: theme.primary }]} />
              <ThemedText type="small">موجودی (واریزی + سود تعلق‌گرفته)</ThemedText>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.lineSample, { backgroundColor: theme.success }]} />
              <ThemedText type="small">سود ماهانه</ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              مبالغ به میلیون تومان
            </ThemedText>
          </View>

          <View style={{ height: LINE_H + AXIS_H, overflow: 'visible' }}>
            {/* خطوط راهنمای افقی + برچسب محور عمودی (راست) */}
            {(
              [
                { y: yAt(maxV), label: tomanM(maxV) },
                { y: yAt(maxV / 2), label: tomanM(maxV / 2) },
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

            {/* خط «سود ماهانه» (زیر خط موجودی رسم می‌شود) */}
            {renderLine(theme.success, 2.5, (p) => p.profit)}

            {/* خط «موجودی» */}
            {renderLine(theme.primary, 3, (p) => p.balance)}

            {/* نقاط + برچسب مبلغ هر ماه */}
            {points.map((p, i) => {
              const x = xAt(i);
              const yb = yAt(p.balance);
              const yp = yAt(p.profit);
              const zero = p.profit <= 0;
              // برچسب سود: زیر نقطه؛ اگر جا نبود (نزدیک صفر)، بالای نقطه
              const profitLabelTop = yp + 20 < LINE_H ? yp + 8 : yp - 18;
              return (
                <View key={`pt-${i}`}>
                  {/* نقطهٔ موجودی + برچسب بالای آن */}
                  <View
                    style={{
                      position: 'absolute',
                      left: x - 5,
                      top: yb - 5,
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
                      top: stagger && i % 2 === 1 ? yb - 31 : yb - 18,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText type="smallBold" style={[styles.tiny, { color: theme.primary }]}>
                      {tomanM(p.balance)}
                    </ThemedText>
                  </View>

                  {/* نقطهٔ سود ماهانه + برچسب زیر آن */}
                  <View
                    style={{
                      position: 'absolute',
                      left: x - 4,
                      top: yp - 4,
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: zero ? theme.danger : theme.success,
                      borderWidth: 2,
                      borderColor: theme.background,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: Math.min(Math.max(x - 24, 0), width - 48),
                      width: 48,
                      top: profitLabelTop,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText
                      type="smallBold"
                      style={[styles.tiny, { color: zero ? theme.danger : theme.success }]}
                    >
                      {tomanM(p.profit)}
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
                  top: LINE_H + 12,
                  height: AXIS_H - 12,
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
  lineSample: { width: 18, height: 3, borderRadius: 2 },
  tiny: { fontSize: 9, lineHeight: 12 },
});

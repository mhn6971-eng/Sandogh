/**
 * نمودار «سود کلی و اصل پرداخت» — به سبک نمودارهای حرفه‌ای «روند دارایی».
 * - خط تیره = اصل پرداخت (مجموع انباشتی پرداخت‌ها) · خط سبز = سود کلی (انباشتی).
 * - ستون‌های سبز روشن = پرداخت هر ماه (اصلِ ماهانه).
 * - چیپ‌های بازهٔ زمانی (همه / ۱ سال / ۶ ماه / ۳ ماه) · شبکهٔ خط‌چین · منحنی نرم (Catmull-Rom).
 * - مبلغ روی نقاط خطوط («میلیون تومان» — واحد کنار نمودار). جمع دو خط = موجودی.
 * - ماه‌ها راست‌به‌چپ: ماه اول (آذر ۱۴۰۵) در راست‌ترین نقطه.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { catmullRomPath, niceTicks, type MemberGrowthPoint } from '@/shared/domain/charts';
import { toFaDigits } from '@/shared/utils/format';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const LINE_H = 190;
const AXIS_H = 26;
const PAD_L = 46;
const PAD_R = 10;
const PAD_T = 30;

const RANGES: { key: string; label: string; months: number }[] = [
  { key: 'all', label: 'همه', months: 0 },
  { key: 'y1', label: '۱ سال', months: 12 },
  { key: 'm6', label: '۶ ماه', months: 6 },
  { key: 'm3', label: '۳ ماه', months: 3 },
];

/** برچسب محور به سبک نمونه: «۳۷۵ M» — مبالغ به میلیون تومان */
function axisM(v: number): string {
  return `${toFaDigits(Math.round(v / 10_000_000))} M`;
}

/** برچسب مبلغ: «۵۱» یا «۵۱٫۵» میلیون تومان */
function tomanM(v: number): string {
  const rounded = Math.round(v / 10_000_000 * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return toFaDigits(text).replace('.', '٫');
}

/** خط‌چین افقی (بدون borderStyle — سازگار با همهٔ مرورگرها) */
function DashedLine({ width, color }: { width: number; color: string }) {
  const dash = 5;
  const gap = 4;
  const count = Math.max(1, Math.floor(width / (dash + gap)));
  return (
    <View style={{ flexDirection: 'row', width, height: 1, opacity: 0.85 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: dash, height: 1, backgroundColor: color, marginRight: gap }} />
      ))}
    </View>
  );
}

export function MemberGrowthChart({ points }: { points: MemberGrowthPoint[] }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [rangeKey, setRangeKey] = useState('all');
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const range = RANGES.find((r) => r.key === rangeKey) ?? RANGES[0];
  const shown = range.months > 0 ? points.slice(-range.months) : points;
  const n = shown.length;

  // انباشت: اصل پرداخت (مجموع پرداخت‌ها) و سود کلی — هر دو از ابتدای سریِ نمایش‌داده‌شده
  const cumPrincipal: number[] = [];
  const cumProfit: number[] = [];
  shown.reduce((acc, p) => {
    const next = acc + p.deposit;
    cumPrincipal.push(next);
    return next;
  }, 0);
  shown.reduce((acc, p) => {
    const next = acc + p.profit;
    cumProfit.push(next);
    return next;
  }, 0);

  // مقیاس مشترک تومان (خطوط + ستون‌ها) — تیک‌های مرتب
  const maxV = Math.max(1, ...cumPrincipal, ...cumProfit);
  const ticks = niceTicks(0, maxV, 5);
  const axisMax = Math.max(ticks.start + ticks.step * (ticks.ticks.length - 1), maxV);
  const plotW = Math.max(80, width - PAD_R - PAD_L);
  const colW = plotW / Math.max(1, n);
  const xAt = (i: number) => width - PAD_R - (i + 0.5) * colW;
  const yOf = (v: number) => PAD_T + (LINE_H - PAD_T) * (1 - v / axisMax);

  const renderSmooth = (color: string, thick: number, values: number[]) => {
    const path = catmullRomPath(
      values.map((v, i) => ({ x: xAt(i), y: Math.max(2, Math.min(LINE_H, yOf(v))) })),
      6,
    );
    return path.map((pt, i) => {
      if (i === 0) return null;
      const a = path[i - 1];
      const dx = pt.x - a.x;
      const dy = pt.y - a.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      return (
        <View
          key={`s-${color}-${i}`}
          style={{
            position: 'absolute',
            left: (a.x + pt.x) / 2 - len / 2,
            top: (a.y + pt.y) / 2 - thick / 2,
            width: len,
            height: thick,
            borderRadius: thick,
            backgroundColor: color,
            transform: [{ rotate: `${angle}deg` }],
          }}
        />
      );
    });
  };

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {width > 0 && n > 0 ? (
        <>
          {/* چیپ‌های بازهٔ زمانی */}
          <View style={styles.chips}>
            {RANGES.map((r) => {
              const active = r.key === rangeKey;
              return (
                <Pressable
                  key={r.key}
                  accessibilityRole="button"
                  onPress={() => setRangeKey(r.key)}
                  style={[styles.chip, { borderColor: active ? theme.primary : theme.border }]}
                >
                  <ThemedText
                    type="small"
                    style={{ fontSize: 10, color: active ? theme.primary : theme.textSecondary, fontWeight: active ? '700' : '500' }}
                  >
                    {r.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {/* راهنما */}
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.lineSample, { backgroundColor: theme.text }]} />
              <ThemedText type="small">اصل پرداخت</ThemedText>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.lineSample, { backgroundColor: theme.primary }]} />
              <ThemedText type="small">سود کلی</ThemedText>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.barSample, { backgroundColor: theme.success, opacity: 0.35 }]} />
              <ThemedText type="small">پرداخت ماهانه</ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              مبالغ به میلیون تومان · جمع دو خط = موجودی
            </ThemedText>
          </View>

          <View style={{ height: LINE_H + AXIS_H, overflow: 'visible' }}>
            {/* شبکهٔ خط‌چین + برچسب‌های محور چپ */}
            {ticks.ticks
              .filter((t) => t <= axisMax)
              .map((t) => (
                <View key={t}>
                  <View style={{ position: 'absolute', left: PAD_L, top: yOf(t) }}>
                    <DashedLine width={plotW} color={theme.border} />
                  </View>
                  <View style={{ position: 'absolute', left: 0, width: PAD_L - 6, top: yOf(t) - 7, alignItems: 'flex-start' }}>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.tiny}>
                      {axisM(t)}
                    </ThemedText>
                  </View>
                </View>
              ))}
            {/* خط پایه */}
            <View style={{ position: 'absolute', left: PAD_L, width: plotW, top: LINE_H, height: 1, backgroundColor: theme.border }} />

            {/* ستون‌های پرداخت ماهانه (سبز روشن) */}
            {shown.map((p, i) => {
              if (p.deposit <= 0) return null;
              const top = yOf(p.deposit);
              const barW = Math.min(9, Math.max(4, colW * 0.26));
              return (
                <View
                  key={`bar-${i}`}
                  style={{
                    position: 'absolute',
                    left: xAt(i) - barW / 2,
                    top,
                    width: barW,
                    height: Math.max(2, LINE_H - top),
                    borderRadius: 3,
                    backgroundColor: theme.success,
                    opacity: 0.28,
                  }}
                />
              );
            })}

            {/* خط سود کلی (سبز) */}
            {renderSmooth(theme.primary, 3, cumProfit)}

            {/* خط اصل پرداخت (تیره) */}
            {renderSmooth(theme.text, 3.5, cumPrincipal)}

            {/* نقاط + برچسب مبلغ هر ماه روی خطوط */}
            {shown.map((p, i) => {
              const x = xAt(i);
              const yd = Math.max(2, yOf(cumPrincipal[i]));
              const yp = Math.max(2, yOf(cumProfit[i]));
              return (
                <View key={`pt-${i}`}>
                  <View
                    style={{
                      position: 'absolute',
                      left: x - 5,
                      top: yd - 5,
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: theme.text,
                      borderWidth: 2,
                      borderColor: theme.background,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: Math.min(Math.max(x - 26, 0), width - 52),
                      width: 52,
                      top: yd - 18,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText type="smallBold" style={[styles.tiny, { color: theme.text }]}>
                      {tomanM(cumPrincipal[i])}
                    </ThemedText>
                  </View>

                  <View
                    style={{
                      position: 'absolute',
                      left: x - 4,
                      top: yp - 4,
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: theme.primary,
                      borderWidth: 2,
                      borderColor: theme.background,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: Math.min(Math.max(x - 26, 0), width - 52),
                      width: 52,
                      top: yp + 7,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText type="smallBold" style={[styles.tiny, { color: theme.primary }]}>
                      {tomanM(cumProfit[i])}
                    </ThemedText>
                  </View>
                </View>
              );
            })}

            {/* برچسب ماه‌ها (عددی، پراکنده) */}
            {shown.map((p, i) => {
              const every = Math.max(1, Math.ceil(n / 4));
              if (i % every !== 0 && i !== n - 1) return null;
              return (
                <View
                  key={`ax-${i}`}
                  style={{
                    position: 'absolute',
                    left: Math.min(Math.max(xAt(i) - 24, 0), width - 48),
                    width: 48,
                    top: LINE_H + 7,
                    alignItems: 'center',
                  }}
                >
                  <ThemedText type="small" themeColor="textSecondary" style={styles.tiny}>
                    {`${toFaDigits(String(p.month).padStart(2, '0'))}/${toFaDigits(String(p.year).slice(-2))}`}
                  </ThemedText>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', minHeight: 40 },
  chips: {
    width: '100%',
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: Spacing.one,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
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
  barSample: { width: 8, height: 12, borderRadius: 3 },
  tiny: { fontSize: 9, lineHeight: 12 },
});

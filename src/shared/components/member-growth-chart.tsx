/**
 * نمودار «کل واریزی‌ها و سود کلی — از ابتدا تا الان»
 * دو خط: «کل واریزی‌ها» (ماندهٔ پایه + واریزی‌ها) و «سود کلی» (سود قراردادی هر نفر از ابتدا).
 * مبالغ روی نمودار «میلیون ریال» است (زیرنویس + راهنما)؛ مقدار میانی خطوط هیچ عددی را جعل نمی‌کند.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { catmullRomPath, niceTicks, type MemberTrendPoint } from '@/shared/domain/charts';
import { toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';
import { useTheme } from '@/theme/use-theme';

interface Props {
  points: MemberTrendPoint[];
  /** پهنای نمودار */
  width?: number;
}

const PAD_LEFT = 10;
const PAD_RIGHT = 10;
const PAD_TOP = 22;
const PAD_BOTTOM = 34;
const SERIES_HEIGHT = 170;

/** برچسب ماه فارسی */
function monthLabel(year: number, month: number): string {
  return `${JALALI_MONTHS[month - 1]} ${toFaDigits(year)}`;
}

export function MemberGrowthChart({ points, width = 320 }: Props) {
  const t = useTheme();
  const H = SERIES_HEIGHT;
  const innerW = Math.max(1, width - PAD_LEFT - PAD_RIGHT);

  if (points.length === 0) {
    return (
      <View style={[styles.wrap, { width }]}>
        <ThemedText type="small">داده‌ای برای نمایش نیست.</ThemedText>
      </View>
    );
  }

  const deposits = points.map((p) => p.cumContrib);
  const profits = points.map((p) => p.profitTotal);
  const yMaxRaw = Math.max(...deposits, ...profits, 1);
  const yMinRaw = Math.min(...deposits, ...profits, 0);
  const { ticks } = niceTicks(yMinRaw, yMaxRaw, 4);
  const yMax = Math.max(yMaxRaw, ticks[ticks.length - 1] ?? yMaxRaw);
  const yMin = Math.min(0, ticks[0] ?? 0);
  const yAt = (v: number) => PAD_TOP + H - ((v - yMin) / (yMax - yMin || 1)) * H;
  // RTL: اولین ماه («از ابتدا») سمت راست
  const xAt = (i: number) => PAD_LEFT + innerW - (points.length === 1 ? 0 : (i / (points.length - 1)) * innerW);

  const line = (values: number[]) => {
    const pts = catmullRomPath(values.map((v, i) => ({ x: xAt(i), y: yAt(v) })), 6);
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
  };

  // برچسب ماه: حداکثر ۵ تا، پلکانی — نقطهٔ آخر («الان») همیشه
  const step = Math.max(1, Math.ceil(points.length / 5));
  const labelIdx: number[] = [];
  for (let i = points.length - 1; i >= 0; i -= step) labelIdx.push(i);
  const last = points.length - 1;

  return (
    <View style={[styles.wrap, { width }]}>
      {/* راهنما */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: t.primary }]} />
          <ThemedText type="small" style={styles.legendLabel}>کل واریزی‌ها</ThemedText>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendLine, { backgroundColor: t.success }]} />
          <ThemedText type="small" style={styles.legendLabel}>سود کلی</ThemedText>
        </View>
      </View>

      <View style={[styles.svg, { width, height: H + PAD_TOP + PAD_BOTTOM }]}>
        {ticks.map((tv) => (
          <React.Fragment key={tv}>
            <View
              style={[
                styles.tickLine,
                { top: yAt(tv), left: PAD_LEFT, width: innerW, backgroundColor: t.border },
              ]}
            />
            <ThemedText type="code" style={[styles.tickLabel, { top: yAt(tv) - 6 }]}>
              {toFaDigits(Math.round(tv / 1_000_000))}
            </ThemedText>
          </React.Fragment>
        ))}

        {/* دو خط */}
        <View style={[styles.lineSvg, { left: 0, top: 0, width, height: H + PAD_TOP + PAD_BOTTOM }]}>
          <svg width={width} height={H + PAD_TOP + PAD_BOTTOM} style={{ position: 'absolute' } as never}>
            <path d={line(deposits)} fill="none" stroke={t.primary} strokeWidth={2.6} />
            <path d={line(profits)} fill="none" stroke={t.success} strokeWidth={2.6} />
            {deposits.map((v, i) => (
              <circle key={`d${i}`} cx={xAt(i)} cy={yAt(v)} r={i === last ? 4.5 : 3} fill={t.primary} />
            ))}
            {profits.map((v, i) => (
              <circle key={`p${i}`} cx={xAt(i)} cy={yAt(v)} r={i === last ? 4.5 : 3} fill={t.success} />
            ))}
          </svg>
        </View>

        {/* برچسب «میلیون ریال» روی محور */}
        <ThemedText type="code" style={[styles.unitNote, { top: 2 }]}>مبالغ: میلیون ریال</ThemedText>

        {/* برچسب مقادیر تجمعی: «کل واریزی‌ها» بالای نقطه، «سود کلی» زیر نقطه — فاصلهٔ امن */}
        <View style={[styles.valueTag, { right: xAt(last) - 34, top: Math.max(0, yAt(deposits[last]) - 26) }]}>
          <ThemedText type="code" style={[styles.valueTagText, { color: t.primary }]}>
            {toFaDigits(Math.round(deposits[last] / 1_000_000))}
          </ThemedText>
        </View>
        <View style={[styles.valueTag, { right: xAt(last) - 34, top: yAt(profits[last]) + 8 }]}>
          <ThemedText type="code" style={[styles.valueTagText, { color: t.success }]}>
            {toFaDigits(Math.round(profits[last] / 1_000_000))}
          </ThemedText>
        </View>

        {/* برچسب ماه‌ها */}
        {labelIdx.map((i) => (
          <ThemedText
            key={`x${i}`}
            type="code"
            style={[styles.xLabel, { right: Math.min(Math.max(xAt(i) - 16, 0), width - 44), top: H + PAD_TOP + 8 }]}
          >
            {monthLabel(points[i].year, points[i].month)}
          </ThemedText>
        ))}
      </View>

      <ThemedText type="small" style={[styles.footer, { color: t.textSecondary }]}>
        «کل واریزی‌ها» = ماندهٔ پایه + واریزی‌های تأییدشده · «سود کلی» = سود قراردادی هر نفر از ابتدا تا هر ماه
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch' },
  legendRow: { flexDirection: 'row-reverse', gap: 14, marginBottom: 6 },
  legendItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendLine: { width: 14, height: 3, borderRadius: 2 },
  legendLabel: { fontSize: 11 },
  svg: { position: 'relative', alignSelf: 'center' },
  lineSvg: { position: 'absolute' },
  tickLine: { position: 'absolute', height: 1 },
  tickLabel: { position: 'absolute', left: 2, fontSize: 9.5, opacity: 0.65 },
  unitNote: { position: 'absolute', left: 2, fontSize: 9.5, opacity: 0.6 },
  xLabel: { position: 'absolute', fontSize: 9.5, opacity: 0.8 },
  valueTag: { position: 'absolute', minWidth: 40, alignItems: 'center' },
  valueTagText: { fontSize: 11, fontWeight: '700' },
  footer: { marginTop: 2, textAlign: 'center', fontSize: 10, lineHeight: 17 },
});

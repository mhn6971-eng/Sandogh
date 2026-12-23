/**
 * کامپوننت‌های پایهٔ رابط کاربری.
 */

import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { ThemedView } from '@/shared/components/themed-view';
import { formatNumber, formatTomanHuman, hasMinus, normalizeDigits, parseSignedAmount, toFaDigits } from '@/shared/utils/format';
import { Radius, Spacing } from '@/theme/theme';
import { useApp } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';

export type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';

/* ---------------------------------------------------------------- دکمه */

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  style,
  ...rest
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
} & Omit<PressableProps, 'style' | 'onPress' | 'children'>) {
  const theme = useTheme();

  const backgrounds: Record<string, string> = {
    primary: theme.primary,
    secondary: theme.backgroundElement,
    danger: theme.danger,
    ghost: 'transparent',
  };
  const textColors: Record<string, string> = {
    primary: theme.onPrimary,
    secondary: theme.text,
    danger: '#FFFFFF',
    ghost: theme.primary,
  };

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: backgrounds[variant],
          borderColor: variant === 'secondary' ? theme.border : 'transparent',
          borderWidth: variant === 'secondary' ? 1 : 0,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
      {...rest}>
      <ThemedText type="smallBold" style={{ color: textColors[variant], textAlign: 'center' }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- کارت */

export function Card({ children, style, ...rest }: ViewProps) {
  return (
    <ThemedView type="backgroundElement" style={[styles.card, style]} {...rest}>
      {children}
    </ThemedView>
  );
}

/* ------------------------------------------------------------- فیلد متنی */

export function TextField({
  label,
  error,
  hint,
  style,
  suffix,
  ...rest
}: TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  /** واحد غیرقابل‌ویرایش داخل کادر — مثلاً «ریال» */
  suffix?: string;
}) {
  const theme = useTheme();
  const { data } = useApp();
  const textScale = data.settings.textSize === 'large' ? 1.22 : 1;
  return (
    <View style={[{ gap: Spacing.one }, style]}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      {suffix ? (
        <View
          style={[
            styles.input,
            {
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: theme.backgroundElement,
              borderColor: error ? theme.danger : theme.border,
            },
          ]}>
          <TextInput
            placeholderTextColor={theme.textSecondary}
            style={{ flex: 1, fontSize: 16 * textScale, color: theme.text, textAlign: 'right', writingDirection: 'rtl', padding: 0, borderWidth: 0 }}
            {...rest}
          />
          <ThemedText type="small" themeColor="textSecondary">{suffix}</ThemedText>
        </View>
      ) : (
        <TextInput
          placeholderTextColor={theme.textSecondary}
          style={[
            styles.input,
            {
              fontSize: 16 * textScale,
              backgroundColor: theme.backgroundElement,
              borderColor: error ? theme.danger : theme.border,
              color: theme.text,
            },
          ]}
          {...rest}
        />
      )}
      {hint && !error ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
      {error ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------ برچسب وضعیت */

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const theme = useTheme();
  const colors: Record<Tone, string> = {
    primary: theme.primary,
    success: theme.success,
    warning: theme.warning,
    danger: theme.danger,
    neutral: theme.textSecondary,
  };
  return (
    <View style={[styles.pill, { backgroundColor: `${colors[tone]}1A` }]}>
      <ThemedText type="smallBold" style={{ color: colors[tone] }}>
        {label}
      </ThemedText>
    </View>
  );
}

/* ------------------------------------------------------- جدول راه‌راه */

/** نشانِ «ردیف سرستون» برای موتور PDF (روی DOM به data-pdf-head تبدیل می‌شود) — هر ردیف عنوانِ جدولِ PDF باید این را داشته باشد */
// «dataSet» ویژگی react-native-web است (در تایپ‌های react-native نیست)؛ پراپِ خام data-* در createDOMProps حذف می‌شود — حتماً dataSet.
export const pdfHeadMarker = { dataSet: { pdfHead: '1' } } as unknown as ViewProps;

export function TableHead({ cells, widths }: { cells: string[]; widths?: number[] }) {
  const theme = useTheme();
  // موتور PDF با این نشان، ردیف سرستون را در ابتدای هر صفحهٔ چاپ تکرار می‌کند.
  return (
    <View {...pdfHeadMarker} style={[styles.tableRow, { backgroundColor: theme.backgroundSelected }]}>
      {cells.map((c, i) => (
        <View key={c + i} style={{ flex: widths?.[i] ?? 1 }}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {c}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

export function ZebraRow({
  index,
  children,
  style,
}: {
  index: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.tableRow,
        {
          backgroundColor: index % 2 === 0 ? theme.backgroundElement : theme.stripe,
          // خط کم‌رنگ دور هر ردیف تا ردیف‌ها کاملاً از هم جدا باشند
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 8,
          marginBottom: 4,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

/* ------------------------------------------------------- حالت خالی */

export function EmptyState({ title, message }: { title: string; message: string }) {
  return (
    <View style={styles.empty}>
      <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
        {title}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={{ textAlign: 'center' }}>
        {message}
      </ThemedText>
    </View>
  );
}

/* --------------------------------------------------- تیتر بخش */

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <ThemedText type="default" style={{ fontWeight: '700', flex: 1 }}>
        {children}
      </ThemedText>
      {right ? <View style={{ flexShrink: 0 }}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: Spacing.two + 2,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: Radius.four,
    padding: Spacing.three,
    gap: Spacing.two,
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
  pill: {
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.half + 1,
    borderRadius: Radius.full,
    alignSelf: 'flex-start',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  empty: {
    gap: Spacing.three,
    alignItems: 'center',
    paddingVertical: Spacing.six,
    paddingHorizontal: Spacing.four,
  },
  sectionTitle: {
    // زیر dir=rtl: «row» یعنی از راست به چپ — عنوان راست می‌نشیند و وسط کلمه نمی‌شکند
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
});

/* ------------------------------------------------------------ مبلغ (ریال + تومان) */

/** مبلغ: ریال (اصلی) و زیرش معادل تومان — ریزتر و کم‌رنگ‌تر */
/** رقم‌های یک مبلغ هرگز وسط عدد نشکنند (در موبایل ۴۲,۳۱۳,۲۰۰ و ۰۰۰ دو خط می‌شد) */
const NO_WRAP = Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as unknown as TextStyle) : undefined;
/** در وب «تومان» خودش یک خط است؛ با \n اگر مبلغ دقیقاً پهنای کادر را پر کند یک خط خالی اضافه می‌افتد */
const OWN_LINE = Platform.OS === 'web' ? ({ display: 'block' } as unknown as TextStyle) : undefined;

export function Money({ value, style }: { value: number; style?: StyleProp<TextStyle> }) {
  return (
    <ThemedText style={style}>
      <Text style={NO_WRAP}>{`${formatNumber(value)} ریال`}</Text>
      <ThemedText style={[{ fontSize: 10.5, lineHeight: 13, opacity: 0.5, fontWeight: '400' }, OWN_LINE]}>{`${OWN_LINE ? '' : '\n'}${formatTomanHuman(value)}`}</ThemedText>
    </ThemedText>
  );
}

/** متن مبلغ چندخطی — خط‌های «تومان» خودکار ریزتر و کم‌رنگ‌تر (قانون تومان) */
export function AmountText({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  return (
    <ThemedText style={style}>
      {text.split('\n').map((line, i) => {
        const content = (i === 0 ? '' : '\n') + line;
        return line.includes('تومان') ? (
          <ThemedText key={i} style={{ fontSize: 10.5, lineHeight: 13, opacity: 0.5, fontWeight: '400' }}>
            {content}
          </ThemedText>
        ) : (
          <ThemedText key={i}>{content}</ThemedText>
        );
      })}
    </ThemedText>
  );
}

/** فیلد مبلغ ریالی — جداکنندهٔ سه‌رقمی زنده + واحد «ریال» داخل کادر + زیرش فقط معادل تومان (خیلی ریز و کم‌رنگ) */
export function AmountField({
  label,
  value,
  onChangeText,
  unit = 'money',
  allowNegative = false,
  ...rest
}: TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  value: string;
  onChangeText: (t: string) => void;
  /** واحد فیلد: پول (ریال + معادل تومان)، درصد (٪)، یا عدد ساده — فقط برای پول معادل تومان نشان داده می‌شود */
  unit?: 'money' | 'percent' | 'count';
  /** علامت منفی هم پذیرفته شود (ماندهٔ بانک) */
  allowNegative?: boolean;
}) {
  const clean = (t: string) => (allowNegative && hasMinus(t) ? '-' : '') + normalizeDigits(t).replace(/[^\d]/g, '');
  const raw = clean(value);
  const amount = parseSignedAmount(raw);
  const display = amount === null ? raw.replace('-', '−') : `${raw.startsWith('-') ? '−' : ''}${toFaDigits(formatNumber(Math.abs(amount)))}`;
  return (
    <View style={{ gap: 2 }}>
      <TextField
        label={label}
        value={display}
        onChangeText={(t) => onChangeText(clean(t))}
        keyboardType="numeric"
        {...rest}
        suffix={unit === 'money' ? 'ریال' : undefined}
      />
      {unit === 'percent' && raw !== '' ? (
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'right' }}>
          {`${formatNumber(Number(raw))} ٪`}
        </ThemedText>
      ) : null}
      {unit === 'money' && amount !== null && amount !== 0 ? (
        <ThemedText style={{ textAlign: 'right', fontSize: 10.5, lineHeight: 13, opacity: 0.5 }}>
          {formatTomanHuman(amount)}
        </ThemedText>
      ) : null}
    </View>
  );
}

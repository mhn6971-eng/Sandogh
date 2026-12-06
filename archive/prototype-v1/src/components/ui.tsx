/**
 * کامپوننت‌های پایهٔ رابط کاربری اپ «صندوق».
 */

import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';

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
  ...rest
}: TextInputProps & {
  label: string;
  error?: string | null;
  hint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View style={[{ gap: Spacing.one }, style]}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          {
            backgroundColor: theme.backgroundElement,
            borderColor: error ? theme.danger : theme.border,
            color: theme.text,
          },
        ]}
        {...rest}
      />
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

/* ----------------------------------------------------------- کارت آماری */

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  style,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const toneColors: Record<Tone, string> = {
    primary: theme.primary,
    success: theme.success,
    warning: theme.warning,
    danger: theme.danger,
    neutral: theme.text,
  };

  return (
    <Card style={[styles.statCard, style]}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={[styles.statValue, { color: toneColors[tone] }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </ThemedText>
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {hint}
        </ThemedText>
      ) : null}
    </Card>
  );
}

/* -------------------------------------------------------- نوار پیشرفت */

export function ProgressBar({ ratio, tone = 'primary' }: { ratio: number; tone?: Tone }) {
  const theme = useTheme();
  const clamped = Math.max(0, Math.min(1, ratio));
  const colors: Record<Tone, string> = {
    primary: theme.primary,
    success: theme.success,
    warning: theme.warning,
    danger: theme.danger,
    neutral: theme.textSecondary,
  };
  return (
    <View style={[styles.progressTrack, { backgroundColor: theme.backgroundSelected }]}>
      <View style={[styles.progressFill, { width: `${clamped * 100}%`, backgroundColor: colors[tone] }]} />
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
    <View style={[styles.pill, { backgroundColor: `${colors[tone]}22` }]}>
      <ThemedText type="smallBold" style={{ color: colors[tone] }}>
        {label}
      </ThemedText>
    </View>
  );
}

/* ------------------------------------------------------- حالت خالی */

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
        {title}
      </ThemedText>
      <ThemedText themeColor="textSecondary" style={{ textAlign: 'center' }}>
        {message}
      </ThemedText>
      {actionLabel && onAction ? <AppButton label={actionLabel} onPress={onAction} style={{ alignSelf: 'stretch' }} /> : null}
    </View>
  );
}

/* ------------------------------------------------------- سرصفحهٔ صفحه */

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          onPress={onBack}
          style={({ pressed }) => [
            styles.backButton,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
          ]}>
          <ThemedText type="default" style={{ color: theme.primary }}>
            →
          </ThemedText>
        </Pressable>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="subtitle" numberOfLines={1}>
          {title}
        </ThemedText>
        {subtitle ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      {right ? <View>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: Radius.four,
    padding: Spacing.three,
    gap: Spacing.two,
    borderWidth: 1,
    borderColor: 'transparent',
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
  statCard: {
    flexGrow: 1,
    flexBasis: '46%',
    gap: Spacing.one,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 30,
    textAlign: 'right',
  },
  progressTrack: {
    height: 8,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: Radius.full,
  },
  pill: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half + 1,
    borderRadius: Radius.full,
    alignSelf: 'flex-start',
  },
  empty: {
    gap: Spacing.three,
    alignItems: 'center',
    paddingVertical: Spacing.six,
    paddingHorizontal: Spacing.four,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/**
 * نشان وضعیت ارسال واریز به سرور:
 * ✓✓ = روی سرور همگام‌شده · ⏳ در صف ارسال = هنوز روی سرور نرفته.
 */
import { ThemedText } from '@/shared/components/themed-text';
import { useTheme } from '@/theme/use-theme';

export function SyncBadge({ syncedAt }: { syncedAt: string | null | undefined }) {
  const theme = useTheme();
  if (syncedAt) {
    return (
      <ThemedText type="small" style={{ color: theme.success, fontWeight: '700' }} accessibilityLabel="همگام‌شده">
        ✓✓
      </ThemedText>
    );
  }
  return (
    <ThemedText type="small" style={{ color: theme.warning }} accessibilityLabel="در صف ارسال">
      ⏳ در صف ارسال
    </ThemedText>
  );
}

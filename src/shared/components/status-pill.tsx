/**
 * Pill وضعیت رنگی مقرر ماهانه:
 * 🟢 «تکمیل» · 🟡 «ناقص»/«واریز نکرده»/«در حال بررسی» · 🔴 «معوق» · ⚪ «آینده»
 */

import { Pill } from '@/shared/components/ui';
import { DUE_STATUS_LABELS, type DueStatus } from '@/shared/domain/calc';

const STATUS_TONES: Record<DueStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  none: 'neutral',
  future: 'neutral',
  paid: 'success',
  partial: 'warning',
  awaiting: 'warning',
  review: 'warning',
  overdue: 'danger',
};

export function StatusPill({ status }: { status: DueStatus }) {
  return <Pill label={DUE_STATUS_LABELS[status]} tone={STATUS_TONES[status]} />;
}

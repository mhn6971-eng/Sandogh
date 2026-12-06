/**
 * Pill وضعیت رنگی مقرر ماهانه:
 * سبز «پرداخت شد» · زرد «در انتظار پرداخت»/«در حال بررسی» · قرمز «معوق»
 */

import { Pill } from '@/shared/components/ui';
import { DUE_STATUS_LABELS, type DueStatus } from '@/shared/domain/calc';

const STATUS_TONES: Record<DueStatus, 'success' | 'warning' | 'danger'> = {
  paid: 'success',
  review: 'warning',
  awaiting: 'warning',
  overdue: 'danger',
};

export function StatusPill({ status }: { status: DueStatus }) {
  return <Pill label={DUE_STATUS_LABELS[status]} tone={STATUS_TONES[status]} />;
}

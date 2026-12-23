import type { InstallmentState } from '@/shared/domain/calc';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';

/** شمارهٔ قسط و سررسید — برای جدول چاپی که مبلغش ستون جدا دارد */
export function overdueLabel(loanId: string, o: InstallmentState): string {
  const due = o.due ? `${toFaDigits(o.due.jd)} ${JALALI_MONTHS[o.due.jm - 1]} ${toFaDigits(o.due.jy)}` : '—';
  return `${loanId} · قسط ${toFaDigits(o.n)} · سررسید ${due}`;
}

/** یک قسط معوق در یک خط: شماره، سررسید و ماندهٔ همان قسط */
export function overdueText(loanId: string, o: InstallmentState): string {
  const part = o.received > 0 ? ` (از ${formatRial(o.amount)})` : '';
  return `${overdueLabel(loanId, o)} · مانده ${formatRial(o.remaining)}${part}`;
}

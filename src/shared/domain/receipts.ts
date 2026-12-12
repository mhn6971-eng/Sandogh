/**
 * آرشیو رسیدها — یکپارچه‌سازی رسیدهای واریز ماهانه و اقساط وام برای مرور/چاپ بر اساس عضو و ماه.
 * خالص (بدون وابستگی UI) تا با آزمون پوشش داده شود.
 */

import { JALALI_MONTHS, formatJalaliShort, isoToJalali } from '@/shared/utils/jalali';
import { toFaDigits } from '@/shared/utils/format';

import type { AppData, PaymentMethod, PaymentReview } from './types';

export type ReceiptKind = 'deposit' | 'installment' | 'check';

export interface ReceiptRow {
  kind: ReceiptKind;
  id: string;
  /** برای وام غیرعضو: null */
  memberId: string | null;
  memberName: string;
  /** ماه مربوط (شمسی) — برای قسط از تاریخ وصول؛ بدون تاریخ: null */
  year: number | null;
  month: number | null;
  amount: number;
  /** تاریخ واریز/وصول (میلادی ISO) */
  date: string | null;
  trackingNumber: string | null;
  method: PaymentMethod | null;
  review: PaymentReview;
  loanId: string | null;
  notes: string;
  /** فقط چک: چک بنام چه کسی ثبت شده */
  payee: string | null;
  /** فقط چک: عکس/اسکن سند چک */
  image: string | null;
}

type ReceiptSource = Pick<AppData, 'payments' | 'installmentReceipts' | 'loanChecks' | 'members' | 'loans'>;

/** ردیف‌های یکپارچهٔ آرشیو — جدیدترین تاریخ اول (بدون تاریخ در انتها) */
export function receiptArchive(data: ReceiptSource): ReceiptRow[] {
  const rows: ReceiptRow[] = [];

  for (const p of data.payments) {
    const member = data.members.find((m) => m.id === p.memberId);
    rows.push({
      kind: 'deposit',
      id: p.id,
      memberId: p.memberId,
      memberName: member?.fullName ?? '—',
      // ماه رسیدِ واریز = ماهی که واریز بابت آن ثبت شده (حتی اگر تاریخ واریز بعد باشد)
      year: p.year,
      month: p.month,
      amount: p.amount,
      date: p.depositDate,
      trackingNumber: p.trackingNumber,
      method: p.method,
      review: p.review,
      loanId: null,
      notes: p.notes,
      payee: null,
      image: null,
    });
  }

  for (const r of data.installmentReceipts) {
    const loan = data.loans.find((l) => l.id === r.loanId);
    const member = loan?.memberUsername ? data.members.find((m) => m.id === loan.memberUsername) : null;
    const jm = r.date ? isoToJalali(r.date) : null;
    rows.push({
      kind: 'installment',
      id: r.id,
      memberId: member?.id ?? null,
      memberName: member?.fullName ?? loan?.borrowerName ?? '—',
      year: jm ? jm.jy : null,
      month: jm ? jm.jm : null,
      amount: r.amount,
      date: r.date,
      trackingNumber: r.trackingNumber,
      method: null,
      review: 'confirmed',
      loanId: r.loanId,
      notes: r.notes,
      payee: null,
      image: null,
    });
  }

  for (const c of data.loanChecks) {
    const loan = data.loans.find((l) => l.id === c.loanId);
    const member = loan?.memberUsername ? data.members.find((m) => m.id === loan.memberUsername) : null;
    const jm = c.issueDate ? isoToJalali(c.issueDate) : null;
    rows.push({
      kind: 'check',
      id: c.id,
      memberId: member?.id ?? null,
      memberName: member?.fullName ?? loan?.borrowerName ?? '—',
      year: jm ? jm.jy : null,
      month: jm ? jm.jm : null,
      amount: c.amount,
      date: c.issueDate,
      // شماره صیادی در ستون «شمارهٔ پیگیری» نمایش داده می‌شود
      trackingNumber: c.sadadNumber || null,
      method: null,
      review: 'confirmed',
      loanId: c.loanId,
      notes: c.notes,
      payee: c.payee,
      image: c.image,
    });
  }

  return rows.sort((a, b) => {
    const da = a.date ?? '';
    const db = b.date ?? '';
    if (da !== db) return da < db ? 1 : -1; // جدیدترین اول
    return a.id < b.id ? 1 : -1;
  });
}

/** برچسب «بابت» رسید */

/** شرح کامل فیش برای نمایش به کاربر — «این فیش مربوط به واریزی آذر در تاریخ فلان است» */
export function receiptCaption(row: ReceiptRow): { title: string; sentence: string } {
  const jdate = row.date ? formatJalaliShort(row.date) : null;
  if (row.kind === 'deposit') {
    const monthName = row.month ? JALALI_MONTHS[row.month - 1] : null;
    const period = monthName && row.year ? `${monthName} ${toFaDigits(row.year)}` : 'ماه نامشخص';
    return {
      title: `فیش واریزی ${period}`,
      sentence: jdate
        ? `این فیش مربوط به واریزی ${period} در تاریخ ${jdate} است.`
        : `این فیش مربوط به واریزی ${period} است (تاریخ ثبت نشده).`,
    };
  }
  if (row.kind === 'check') {
    const loan = row.loanId ?? 'وام';
    const sadad = row.trackingNumber ? `به شماره صیادی ${toFaDigits(row.trackingNumber)}` : 'بدون شماره صیادی';
    const payee = row.payee ? ` بنام ${row.payee}` : '';
    return {
      title: `چک قسط ${loan}`,
      sentence: jdate
        ? `این چک برای قسط ${loan} در تاریخ ${jdate} ${sadad}${payee} صادر شده است.`
        : `این چک برای قسط ${loan} ${sadad}${payee} است (تاریخ ثبت نشده).`,
    };
  }
  const loan = row.loanId ?? 'وام';
  return {
    title: `فیش قسط ${loan}`,
    sentence: jdate
      ? `این فیش مربوط به پرداخت قسط ${loan} در تاریخ ${jdate} است.`
      : `این فیش مربوط به پرداخت قسط ${loan} است (تاریخ ثبت نشده).`,
  };
}

export function receiptLabel(row: ReceiptRow): string {
  if (row.kind === 'deposit') {
    return row.year && row.month ? `واریز ماهانه ${toFaDigits(row.year)}/${toFaDigits(row.month)}` : 'واریز ماهانه';
  }
  if (row.kind === 'check') return `چک قسط ${row.loanId ?? 'وام'}`;
  return `قسط ${row.loanId ?? 'وام'}`;
}

export interface ReceiptMonthOption {
  key: string; // 'YYYY-M'
  label: string;
  year: number;
  month: number;
}

/** ماه‌های موجود در آرشیو (جدیدترین اول) — برای فیلتر ماه */
export function receiptMonths(rows: ReceiptRow[]): ReceiptMonthOption[] {
  const seen = new Map<string, ReceiptMonthOption>();
  for (const row of rows) {
    if (!row.year || !row.month) continue;
    const key = `${row.year}-${row.month}`;
    if (!seen.has(key)) {
      seen.set(key, {
        key,
        label: `${JALALI_MONTHS[row.month - 1]} ${toFaDigits(row.year)}`,
        year: row.year,
        month: row.month,
      });
    }
  }
  return [...seen.values()].sort((a, b) => (a.year !== b.year ? b.year - a.year : b.month - a.month));
}

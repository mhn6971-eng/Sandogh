/**
 * دادهٔ نمودارها + گزارش سالانهٔ گردش صندوق (خالص — برای تست):
 * - نمودار واریز ماهانه: جمع واریزهای تأییدشدهٔ هر ماه (چند ماه اخیر).
 * - نمودار سهم اعضا: سهم هر عضو از کل واریزهای تأییدشده.
 * - نمودار وضعیت وام‌ها: اصلِ وام‌های تسویه‌شده/جاری/عقب‌افتاده.
 * - گزارش سالانه: گردش یک سال شمسی — فقط مقادیرِ تعریف‌شده (بدون حدس).
 */

import type { AppData, ISODate } from './types';
import { ERA_START, loanSchedule, memberReport, paidOfMember } from './calc';
import { isoToJalali } from '@/shared/utils/jalali';

export interface BarDatum {
  label: string;
  value: number;
}

/** آخرین N ماه از آذر ۱۴۰۵: جمع واریزهای تأییدشدهٔ هر ماه */
export function monthlyDepositsChart(data: AppData, months = 6, today: ISODate = todayISOSafe()): BarDatum[] {
  const out: BarDatum[] = [];
  const end = isoToJalali(today);
  let y = end.jy;
  let m = end.jm;
  for (let i = 0; i < months; i += 1) {
    if (y < ERA_START.year || (y === ERA_START.year && m < ERA_START.month)) break;
    let total = 0;
    for (const member of data.members) total += paidOfMember(data.payments, member.id, y, m);
    out.unshift({ label: `${y}/${m}`, value: total });
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

/** سهم هر عضو از کل واریزهای تأییدشده (به ترتیب مبلغ) */
export function membersDepositsChart(data: AppData): BarDatum[] {
  return data.members
    .map((m) => ({
      label: m.fullName,
      value: data.payments.filter((p) => p.memberId === m.id && p.review === 'confirmed').reduce((s, p) => s + p.amount, 0),
    }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
}

export type LoanStatus = 'settled' | 'current' | 'overdue';

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  settled: 'تسویه‌شده',
  current: 'جاری',
  overdue: 'عقب‌افتاده',
};

/** اصلِ وام‌ها بر اساس وضعیت (از وام‌های اعضا) */
export function loansStatusChart(data: AppData, today: ISODate = todayISOSafe()): BarDatum[] {
  const sums: Record<LoanStatus, number> = { settled: 0, current: 0, overdue: 0 };
  const jal = isoToJalali(today);
  for (const loan of data.loans) {
    const s = loanSchedule(loan, jal.jy, jal.jm, today);
    // معیار: اگر معوق دارد → عقب‌افتاده؛ وگرنه اگر مانده دارد → جاری؛ وگرنه تسویه‌شده
    const st: LoanStatus = s.remainingTotal <= 0 ? 'settled' : s.overdueAmount > 0 ? 'overdue' : 'current';
    sums[st] += loan.principal;
  }
  return (Object.keys(sums) as LoanStatus[]).map((k) => ({ label: LOAN_STATUS_LABELS[k], value: sums[k] }));
}

export interface AnnualReport {
  year: number;
  /** واریزهای تأییدشدهٔ سال + ماه‌ها */
  depositsTotal: number;
  depositsByMonth: BarDatum[];
  /** واریزهای در انتظار بررسیِ سال */
  pendingTotal: number;
  /** وام‌های پرداخت‌شده در سال (اصل) */
  loansDisbursedTotal: number;
  /** اقساط وصول‌شدهٔ سال (فیش‌دار) */
  installmentsCollectedTotal: number;
  /** هزینه‌های ثبت‌شدهٔ سال */
  expensesTotal: number;
  /** شمارنده‌ها */
  memberCount: number;
  activeLoanCount: number;
}

function jalaliYearOf(iso: ISODate | null): number | null {
  if (!iso) return null;
  return isoToJalali(iso).jy;
}

/** گزارش گردش یک سال شمسی */
export function annualReport(data: AppData, year: number): AnnualReport {
  const inYear = (iso: ISODate | null) => jalaliYearOf(iso) === year;

  const depositsByMonth: BarDatum[] = [];
  let depositsTotal = 0;
  let pendingTotal = 0;
  for (let m = 1; m <= 12; m += 1) {
    let total = 0;
    for (const member of data.members) total += paidOfMember(data.payments, member.id, year, m);
    if (total > 0) depositsByMonth.push({ label: `${year}/${m}`, value: total });
    depositsTotal += total;
    pendingTotal += data.payments
      .filter((p) => p.year === year && p.month === m && p.review === 'pending')
      .reduce((s, p) => s + p.amount, 0);
  }

  const loansDisbursedTotal = data.loans
    .filter((l) => inYear(l.disbursedAt))
    .reduce((s, l) => s + l.principal, 0);

  const installmentsCollectedTotal = data.installmentReceipts
    .filter((r) => inYear(r.date))
    .reduce((s, r) => s + r.amount, 0);

  const expensesTotal = data.expenses.filter((e) => inYear(e.date)).reduce((s, e) => s + e.amount, 0);

  return {
    year,
    depositsTotal,
    depositsByMonth,
    pendingTotal,
    loansDisbursedTotal,
    installmentsCollectedTotal,
    expensesTotal,
    memberCount: data.members.length,
    activeLoanCount: data.loans.filter((l) => loanSchedule(l, year, 12).remainingTotal > 0).length,
  };
}

function todayISOSafe(): ISODate {
  return new Date().toISOString().slice(0, 10);
}

/* ------------------------------------- سری «سود و موجودی» عضو (نمودار گزارش عضو) */

export interface MemberGrowthPoint {
  year: number;
  month: number;
  /** سود تعلق‌گرفتهٔ این ماه (ریال) — صفر برای ماه‌هایی که سودشان صفر شده */
  profit: number;
  /** موجودی حساب عضو: جمع واریزی از پایه + سود تعلق‌گرفتهٔ تجمعی (ریال) */
  balance: number;
}

/**
 * سری ماهانهٔ «سود و موجودی» عضو از آذر ۱۴۰۵ تا ماه انتخابی — فقط ماه‌های سپری‌شده
 * (ماه‌های آینده پیش‌بینی نمی‌شوند؛ سود ماه‌های صفرشده صفر است).
 */
export function memberGrowthSeries(
  data: AppData,
  memberId: string,
  year: number,
  month: number,
  today: ISODate = todayISOSafe(),
): MemberGrowthPoint[] {
  const report = memberReport(data, memberId, year, month, today);
  if (!report) return [];
  const t = isoToJalali(today);
  const currentIdx = t.jy * 12 + t.jm;
  const monthly = report.shareCount * report.monthlyProfitPerShare;
  let accrued = 0;
  const out: MemberGrowthPoint[] = [];
  for (const row of report.rows) {
    if (row.year * 12 + row.month > currentIdx) break; // ماه آینده — پیش‌بینی نکن
    const profit = row.profitForfeited ? 0 : monthly;
    accrued += profit;
    out.push({ year: row.year, month: row.month, profit, balance: row.cumulative + accrued });
  }
  return out;
}

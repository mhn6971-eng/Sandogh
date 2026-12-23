/**
 * دادهٔ نمودارها + گزارش سالانهٔ گردش صندوق (خالص — برای تست):
 * - نمودار واریز ماهانه: جمع واریزهای تأییدشدهٔ هر ماه (چند ماه اخیر).
 * - نمودار سهم اعضا: سهم هر عضو از کل واریزهای تأییدشده.
 * - نمودار وضعیت وام‌ها: اصلِ وام‌های تسویه‌شده/جاری/عقب‌افتاده.
 * - گزارش سالانه: گردش یک سال شمسی — فقط مقادیرِ تعریف‌شده (بدون حدس).
 */

import type { AppData, ISODate } from './types';
import { ERA_START, isLoanPlanned, isProfitForfeited, loanSchedule, memberReport, monthlyProfitPool, paidOfMember, sumPaymentsUpTo } from './calc';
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
    if (isLoanPlanned(loan)) continue;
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
    .filter((l) => inYear(l.disbursedAt) && !isLoanPlanned(l))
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
    activeLoanCount: data.loans.filter((l) => !isLoanPlanned(l) && loanSchedule(l, year, 12).remainingTotal > 0).length,
  };
}

function todayISOSafe(): ISODate {
  return new Date().toISOString().slice(0, 10);
}

/* ------------------------------------- سری «سود و موجودی» عضو (نمودار گزارش عضو) */

export interface MemberGrowthPoint {
  year: number;
  month: number;
  /** سود تعلق‌گرفتهٔ این ماه (ریال) — خالص: صفر برای ماه‌هایی که سودشان صفر شده */
  profit: number;
  /** سود تعلق‌گرفتهٔ ناخالص این ماه (ریال) — کل سود قراردادی، حتی برای ماه‌های صفرشده */
  profitGross: number;
  /** موجودی حساب عضو: جمع واریزی از پایه + سود تعلق‌گرفتهٔ تجمعی (ریال) */
  balance: number;
  /** واریزی تأییدشدهٔ همان ماه (ریال) */
  deposit: number;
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
  const totalSharesAll = data.members.reduce((sum, mm) => sum + mm.shares, 0);
  let accrued = 0;
  const out: MemberGrowthPoint[] = [];
  for (const row of report.rows) {
    if (row.year * 12 + row.month > currentIdx) break; // ماه آینده — پیش‌بینی نکن
    // موتور سود: سود تقسیمی ماه = سهم عضو از استخر ماه (خالصِ قسط‌های چرخه)
    const monthly =
      totalSharesAll > 0
        ? Math.round((monthlyProfitPool(data.settings, row.year, row.month) * report.shareCount) / totalSharesAll)
        : 0;
    const profit = row.profitForfeited ? 0 : monthly;
    accrued += profit;
    out.push({ year: row.year, month: row.month, profit, profitGross: monthly, balance: row.cumulative + accrued, deposit: row.paid });
  }
  return out;
}

/* ------------------------- سری «کل واریزی‌ها و سود کلی» از ابتدا تا الان ------------------------- */

export interface MemberTrendPoint {
  year: number;
  month: number;
  /** «کل واریزی‌ها تا این ماه» = ماندهٔ پایه + جمع واریزی‌های تأییدشده تا این ماه (ریال) */
  cumContrib: number;
  /** «سود کلی از ابتدا تا این ماه» = ماهانه × ماه‌های دورهٔ تقسیم تا این ماه، منهای ماه‌های صفرشده (ریال) */
  profitTotal: number;
  /** واریزی تأییدشدهٔ همان ماه (ریال) */
  deposit: number;
}

/**
 * سری نمودار «کل واریزی‌ها و سود کلی» از ابتدا (شروع دورهٔ تقسیم سود = profitMonths ماه پیش از ماه انتخابی)
 * تا ماه انتخابی. در ماه انتخابی: کل واریزی = totalContributions و سود کلی = memberProfit دقیقاً.
 */
export function memberTrendSeries(
  data: AppData,
  memberId: string,
  year: number,
  month: number,
  today: ISODate = todayISOSafe(),
): MemberTrendPoint[] {
  const report = memberReport(data, memberId, year, month, today);
  if (!report) return [];
  const member = report.member;
  const baseUntilAban = report.baseUntilAban;
  const monthlyAccrual = report.shareCount * report.monthlyProfitPerShare;
  const months = Math.max(1, data.settings.profitMonths);
  // ابتدای دورهٔ تقسیم: months ماه پیش از ماه انتخابی («از ابتدا تا الان»)
  let y = year;
  let m = month;
  for (let i = 0; i < months - 1; i += 1) {
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
  }
  const out: MemberTrendPoint[] = [];
  let accrued = 0;
  const t = isoToJalali(today);
  const endKey = Math.min(year * 12 + month, t.jy * 12 + t.jm);
  while (y * 12 + m <= endKey) {
    const inEra = y > ERA_START.year || (y === ERA_START.year && m >= ERA_START.month);
    // سود «تعلق‌گرفته»: ماهانه به‌ازای هر ماه دورهٔ تقسیم؛ ماه‌های صفرشدهٔ عصر صفر می‌شوند
    const forfeited = inEra && isProfitForfeited(data, member, y, m, today);
    if (!forfeited) accrued += monthlyAccrual;
    const profitTotal = accrued;
    const paid = paidOfMember(data.payments, member.id, y, m);
    const cumContrib = baseUntilAban + sumPaymentsUpTo(data.payments, member.id, y, m, 'confirmed');
    out.push({ year: y, month: m, cumContrib, profitTotal, deposit: paid });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/* ------------------------------------- هندسهٔ نمودار (خالص — قابل تست) */

/** تیک‌های مرتب محور (گام‌های ۱/۲/۲٫۵/۵/۱۰×توان ده) — برچسب‌های تمیز محور عمودی */
export function niceTicks(min: number, max: number, count = 5): { start: number; step: number; ticks: number[] } {
  const span = Math.max(1, max - min);
  const rawStep = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) ticks.push(Math.round(v));
  return { start, step, ticks };
}

/**
 * هموارسازی Catmull-Rom: منحنی نرم از میان همهٔ نقاط داده (خودِ نقاط عبور می‌کند).
 * هر بازه به samplesPerSeg تکهٔ کوتاه تقسیم می‌شود تا با Viewهای ساده رسم شود.
 */
export function catmullRomPath(pts: { x: number; y: number }[], samplesPerSeg = 6): { x: number; y: number }[] {
  if (pts.length < 3) return pts.map((p) => ({ x: p.x, y: p.y }));
  const out: { x: number; y: number }[] = [{ x: pts[0].x, y: pts[0].y }];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 1; j <= samplesPerSeg; j += 1) {
      const t = j / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

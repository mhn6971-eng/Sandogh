/**
 * گزارش روزانهٔ «اقساط معوق و واریزها» برای کانال بله (خالص و قابل آزمون).
 * - واریز: برای هر عضو، ماه‌به‌ماهِ کسری ردیف‌های ثبت‌شده (مقرر منهای واریزی همان ردیف) از شروع دوره.
 * - وام: هر قسطِ گذشته و پرداخت‌نشده، با سررسید و مبلغ.
 * خروجی = چند پیام (هر کدام زیر حد بله)، تا هیچ نفری وسط دو پیام نیفتد.
 */

import { ERA_START, compareYearMonth, hasDepositRecord, installmentSchedule, isLoanPlanned, memberActiveInMonth, recordedShortage } from '@/shared/domain/calc';
import type { AppData, ISODate } from '@/shared/domain/types';
import { formatRialOnly, toFaDigits } from '@/shared/utils/format';
import { isoToJalali, JALALI_MONTHS, jalaliToISO } from '@/shared/utils/jalali';

/** حد هر پیام (کمی زیر ۴۰۹۶ کاراکتر بله) */
export const REPORT_CHUNK_CHARS = 3400;

export interface DepositMonth {
  year: number;
  month: number;
  short: number;
}

export interface DepositArrear {
  memberId: string;
  name: string;
  code: string;
  months: DepositMonth[];
  owed: number;
}

export interface LoanArrear {
  borrower: string;
  loanId: string;
  n: number;
  dueLabel: string;
  amount: number;
}

export function depositArrears(data: AppData, today: ISODate): DepositArrear[] {
  const now = isoToJalali(today);
  const out: DepositArrear[] = [];
  for (const member of data.members) {
    const row: DepositArrear = { memberId: member.id, name: member.fullName.trim(), code: member.code.trim(), months: [], owed: 0 };
    let y: number = ERA_START.year;
    let m: number = ERA_START.month;
    while (compareYearMonth(y, m, now.jy, now.jm) <= 0) {
      if (memberActiveInMonth(member, y, m)) {
        const short = recordedShortage(data.settings, data.payments, member, y, m);
        if (short > 0) {
          row.months.push({ year: y, month: m, short });
          row.owed += short;
        }
      }
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    if (row.owed > 0) out.push(row);
  }
  return out.sort((a, b) => b.owed - a.owed);
}

/** اعضایی که برای ماه جاری هنوز ردیف واریز ندارند — فقط یادآوری است و بدهی حساب نمی‌شود */
export function membersWithoutRecord(data: AppData, today: ISODate): string[] {
  const now = isoToJalali(today);
  return data.members
    .filter((m) => m.shares > 0 && memberActiveInMonth(m, now.jy, now.jm) && !hasDepositRecord(data.payments, m.id, now.jy, now.jm))
    .map((m) => m.fullName.trim());
}

/** تعداد روزِ پیش‌نگری قسط‌های آینده */
export const UPCOMING_DAYS = 3;

export interface LoanInstallmentRow {
  borrower: string;
  loanId: string;
  n: number;
  dueLabel: string;
  amount: number;
  dueISO: ISODate;
}

function addDaysISO(iso: ISODate, days: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/** قسط‌های پرداخت‌نشده: معوق (سررسید گذشته) و نزدیک (امروز تا UPCOMING_DAYS روز آینده) */
export function loanInstallments(data: AppData, today: ISODate): { overdue: LoanInstallmentRow[]; upcoming: LoanInstallmentRow[] } {
  const horizon = addDaysISO(today, UPCOMING_DAYS);
  const overdue: LoanInstallmentRow[] = [];
  const upcoming: LoanInstallmentRow[] = [];
  for (const loan of data.loans) {
    if ((loan.status ?? 'active') !== 'active' || isLoanPlanned(loan)) continue;
    const borrower = loan.borrowerName.trim() || loan.id;
    for (const row of installmentSchedule(loan, today, data.installmentReceipts)) {
      if (row.status === 'paid') continue;
      const d = row.due;
      const dueISO = jalaliToISO(d);
      const item: LoanInstallmentRow = { borrower, loanId: loan.id, n: row.n, dueLabel: `${d.jy}/${d.jm}/${d.jd}`, amount: row.remaining, dueISO };
      if (dueISO < today) overdue.push(item);
      else if (dueISO <= horizon) upcoming.push(item);
    }
  }
  const byDue = (a: LoanInstallmentRow, b: LoanInstallmentRow) => a.dueISO.localeCompare(b.dueISO);
  return { overdue: overdue.sort(byDue), upcoming: upcoming.sort(byDue) };
}

export function loanArrears(data: AppData, today: ISODate): LoanArrear[] {
  return loanInstallments(data, today).overdue.map((r) => ({ borrower: r.borrower, loanId: r.loanId, n: r.n, dueLabel: r.dueLabel, amount: r.amount }));
}

const RULE = '━━━━━━━━━━━━━━━━━━━━━━━';

/** مبلغ با ارقام فارسی و واحد «ریال» (یک‌بار) */
function money(v: number): string {
  return toFaDigits(formatRialOnly(v)).replace(/,/g, '٬');
}

/** روزهای ماه شمسی که ارسال خودکار گزارش اقساط معوق انجام می‌شود: شروع هر دورهٔ ده‌روزه */
export const OVERDUE_SEND_DAYS = [1, 11, 21];

/** کلید دورهٔ ده‌روزه برای جلوگیری از ارسال تکراری: «۱۴۰۵-۹-۲» یعنی روز ۱۱ تا ۲۰ آذر */
export function overdueSendWindow(iso: ISODate): string {
  const j = isoToJalali(iso);
  const idx = j.jd <= 10 ? 1 : j.jd <= 20 ? 2 : 3;
  return `${j.jy}-${j.jm}-${idx}`;
}

/** جداکنندهٔ بین دو نفر/دو قسط داخل یک بخش */
const SEP = '━━━━━━━━━━━';

/** خروجی: فهرست پیام‌ها (هر کدام زیر حد مجاز). پیام اول شامل سربرگ است. */
export function buildDailyReportChunks(data: AppData, today: ISODate): string[] {
  const t = isoToJalali(today);
  const dateLabel = toFaDigits(`${t.jy}/${String(t.jm).padStart(2, '0')}/${String(t.jd).padStart(2, '0')}`);
  const deposits = depositArrears(data, today);
  const { overdue: loans, upcoming } = loanInstallments(data, today);
  const unrecorded = membersWithoutRecord(data, today);
  const depositTotal = deposits.reduce((s, r) => s + r.owed, 0);
  const loanTotal = loans.reduce((s, r) => s + r.amount, 0);
  const upcomingTotal = upcoming.reduce((s, r) => s + r.amount, 0);

  // هر «بلوک» یک نفر یا یک قسط است؛ بلوک‌ها هرگز وسط دو پیام شکسته نمی‌شوند
  const withSep = (blocks: string[]) => blocks.map((b, i) => (i < blocks.length - 1 ? `${b}\n${SEP}` : b));
  const depositBlocks = withSep(
    deposits.map((r, i) => {
      const who = r.code ? `${r.name} (کد ${r.code})` : r.name;
      const lines = [`${toFaDigits(i + 1)}. ${who}`];
      for (const mo of r.months) {
        lines.push(`   • ${JALALI_MONTHS[mo.month - 1]} ${toFaDigits(mo.year)}: ${money(mo.short)}`);
      }
      lines.push(`   ▸ جمع بدهی: ${money(r.owed)}`);
      return lines.join('\n');
    }),
  );
  const installmentBlock = (r: LoanInstallmentRow, i: number) =>
    [
      `${toFaDigits(i + 1)}. ${r.borrower} (شماره ${r.loanId})`,
      `   • قسط ${toFaDigits(r.n)} — سررسید ${toFaDigits(r.dueLabel)}`,
      `   ▸ مبلغ: ${money(r.amount)}`,
    ].join('\n');
  const loanBlocks = withSep(loans.map(installmentBlock));
  const upcomingBlocks = withSep(upcoming.map(installmentBlock));

  const header = [`📣 گزارش روزانهٔ صندوق — ${dateLabel}`, RULE];
  const sections: { head: string[]; blocks: string[]; empty: string }[] = [
    {
      head: [
        '💰 واریزهای مقرر ماهیانه',
        `عقب‌افتاده: ${toFaDigits(deposits.length)} نفر`,
        `— جمع کسری ${money(depositTotal)}`,
        ...(unrecorded.length > 0
          ? [`ℹ️ بدون ثبت واریز در ${JALALI_MONTHS[t.jm - 1]}: ${toFaDigits(unrecorded.length)} نفر (بدهی حساب نمی‌شود)`]
          : []),
      ],
      blocks: depositBlocks,
      empty: 'همه واریزهای مقرر ماهیانه به‌موقع است.',
    },
    {
      head: [`🏦 اقساط معوق وام‌ها: ${toFaDigits(loans.length)} قسط`, `— جمع اقساط معوق : ${money(loanTotal)}`],
      blocks: loanBlocks,
      empty: 'قسط معوقی نیست.',
    },
    {
      head: [`⏳ قسط‌های ${toFaDigits(UPCOMING_DAYS)} روز آینده: ${toFaDigits(upcoming.length)} قسط — جمع ${money(upcomingTotal)}`],
      blocks: upcomingBlocks,
      empty: 'قسط نزدیکی در این بازه نیست.',
    },
  ];

  // بسته‌بندی بلوک‌ها در پیام‌ها
  const messages: string[] = [];
  let current = header.join('\n');
  const push = (chunk: string) => {
    if (current.length + chunk.length + 2 > REPORT_CHUNK_CHARS && current !== '') {
      messages.push(current);
      current = `(ادامه) ${dateLabel}`;
    }
    current = `${current}\n\n${chunk}`;
  };
  sections.forEach((section, idx) => {
    push([...section.head, RULE].join('\n'));
    if (section.blocks.length === 0) push(section.empty);
    for (const block of section.blocks) push(block);
    if (idx < sections.length - 1) push(RULE);
  });
  messages.push(current);
  return messages;
}

/** تک‌پیام (برای سازگاری) — همهٔ قطعات با هم */
export function buildDailyReport(data: AppData, today: ISODate): string {
  return buildDailyReportChunks(data, today).join('\n\n');
}

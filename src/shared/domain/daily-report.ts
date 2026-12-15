/**
 * گزارش روزانهٔ «اقساط معوق و واریزها» برای کانال بله (خالص و قابل آزمون).
 * - واریز: برای هر عضو، ماه‌به‌ماهِ کسری (مقرر منهای تأییدشده) از شروع دوره.
 * - وام: هر قسطِ گذشته و پرداخت‌نشده، با سررسید و مبلغ.
 * خروجی = چند پیام (هر کدام زیر حد بله)، تا هیچ نفری وسط دو پیام نیفتد.
 */

import { ERA_START, compareYearMonth, dueOfMember, installmentSchedule, memberActiveInMonth, paidOfMember } from '@/shared/domain/calc';
import type { AppData, ISODate } from '@/shared/domain/types';
import { formatRialOnly, toFaDigits } from '@/shared/utils/format';
import { isoToJalali, JALALI_MONTHS } from '@/shared/utils/jalali';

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
        const due = dueOfMember(data.settings, member, y, m);
        const short = due - paidOfMember(data.payments, member.id, y, m);
        if (due > 0 && short > 0) {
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

export function loanArrears(data: AppData, today: ISODate): LoanArrear[] {
  const t = isoToJalali(today);
  const out: LoanArrear[] = [];
  for (const loan of data.loans) {
    if (loan.status === 'cancelled') continue;
    const borrower = loan.borrowerName.trim() || loan.id;
    for (const row of installmentSchedule(loan, today, data.installmentReceipts)) {
      if (row.status !== 'due') continue;
      const d = row.due;
      const before = d.jy < t.jy || (d.jy === t.jy && d.jm < t.jm) || (d.jy === t.jy && d.jm === t.jm && d.jd < t.jd);
      if (!before) continue;
      out.push({ borrower, loanId: loan.id, n: row.n, dueLabel: `${d.jd}/${d.jm}/${d.jy}`, amount: row.amount });
    }
  }
  return out;
}

const RULE = '━━━━━━━━━━━━━━';

/** مبلغ با ارقام فارسی و واحد «ریال» (یک‌بار) */
function money(v: number): string {
  return toFaDigits(formatRialOnly(v)).replace(/,/g, '٬');
}

/** خروجی: فهرست پیام‌ها (هر کدام زیر حد مجاز). پیام اول شامل سربرگ است. */
export function buildDailyReportChunks(data: AppData, today: ISODate): string[] {
  const t = isoToJalali(today);
  const dateLabel = toFaDigits(`${t.jy}/${String(t.jm).padStart(2, '0')}/${String(t.jd).padStart(2, '0')}`);
  const deposits = depositArrears(data, today);
  const loans = loanArrears(data, today);
  const depositTotal = deposits.reduce((s, r) => s + r.owed, 0);
  const loanTotal = loans.reduce((s, r) => s + r.amount, 0);

  // هر «بلوک» یک نفر یا یک قسط است؛ بلوک‌ها هرگز وسط دو پیام شکسته نمی‌شوند
  const blocks: string[] = [];
  deposits.forEach((r, i) => {
    const who = r.code ? `${r.name} (کد ${r.code})` : r.name;
    const lines = [`${toFaDigits(i + 1)}. ${who}`];
    for (const mo of r.months) {
      lines.push(`   • ${JALALI_MONTHS[mo.month - 1]} ${toFaDigits(mo.year)}: ${money(mo.short)}`);
    }
    lines.push(`   ▸ جمع بدهی: ${money(r.owed)}`);
    blocks.push(lines.join('\n'));
  });
  const loanBlocks = loans.map((r, i) =>
    [
      `${toFaDigits(i + 1)}. ${r.borrower} (وام ${r.loanId})`,
      `   • قسط ${toFaDigits(r.n)} — سررسید ${toFaDigits(r.dueLabel)}`,
      `   ▸ مبلغ: ${money(r.amount)}`,
    ].join('\n'),
  );

  const header = [`📣 گزارش روزانهٔ صندوق — ${dateLabel}`, RULE];
  const depositHeader = `💰 واریزهای عقب‌افتاده: ${toFaDigits(deposits.length)} نفر — جمع کسری ${money(depositTotal)}`;
  const loanHeader = `🏦 اقساط معوق وام‌ها: ${toFaDigits(loans.length)} قسط — جمع ${money(loanTotal)}`;

  const sections: string[][] = [];
  sections.push([depositHeader, RULE, ...(blocks.length ? blocks : ['همه واریزها به‌موقع است.'])]);
  sections.push([loanHeader, RULE, ...(loanBlocks.length ? loanBlocks : ['قسط معوقی نیست.'])]);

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
  for (const section of sections) {
    // سربرگ بخش + بلوک‌ها
    push(section.slice(0, 2).join('\n'));
    for (const block of section.slice(2)) push(block);
  }
  messages.push(current);
  return messages;
}

/** تک‌پیام (برای سازگاری) — همهٔ قطعات با هم */
export function buildDailyReport(data: AppData, today: ISODate): string {
  return buildDailyReportChunks(data, today).join('\n\n');
}

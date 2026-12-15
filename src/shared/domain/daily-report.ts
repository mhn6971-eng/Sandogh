/**
 * گزارش روزانهٔ «اقساط معوق و واریزها» برای کانال بله (خالص و قابل آزمون).
 * - واریز: هر عضو در هر ماه از شروع دوره که مقرر داشته و تأیید‌شده کمتر است (کسری)، با جمع کسری.
 * - وام: هر قسطِ گذشته و پرداخت‌نشده (سررسیدِ قبل از امروز).
 */

import { ERA_START, compareYearMonth, dueOfMember, installmentSchedule, memberActiveInMonth, paidOfMember } from '@/shared/domain/calc';
import type { AppData, ISODate } from '@/shared/domain/types';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { isoToJalali, JALALI_MONTHS } from '@/shared/utils/jalali';

export const REPORT_MAX_CHARS = 3800;

export interface DepositArrear {
  memberId: string;
  name: string;
  code: string;
  months: number;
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
  const byMember = new Map<string, DepositArrear>();
  for (const member of data.members) {
    let y: number = ERA_START.year;
    let m: number = ERA_START.month;
    while (compareYearMonth(y, m, now.jy, now.jm) <= 0) {
      if (memberActiveInMonth(member, y, m)) {
        const due = dueOfMember(data.settings, member, y, m);
        const paid = paidOfMember(data.payments, member.id, y, m);
        const short = due - paid;
        if (due > 0 && short > 0) {
          const row = byMember.get(member.id) ?? {
            memberId: member.id,
            name: member.fullName.trim(),
            code: member.code.trim(),
            months: 0,
            owed: 0,
          };
          row.months += 1;
          row.owed += short;
          byMember.set(member.id, row);
        }
      }
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }
  return [...byMember.values()].sort((a, b) => b.owed - a.owed);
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

export function buildDailyReport(data: AppData, today: ISODate): string {
  const t = isoToJalali(today);
  const deposits = depositArrears(data, today);
  const loans = loanArrears(data, today);
  const depositTotal = deposits.reduce((s, r) => s + r.owed, 0);
  const loanTotal = loans.reduce((s, r) => s + r.amount, 0);

  const lines: string[] = [];
  lines.push(`📣 گزارش روزانهٔ صندوق — ${toFaDigits(`${t.jy}/${String(t.jm).padStart(2, '0')}/${String(t.jd).padStart(2, '0')}`)}`);
  lines.push('');
  lines.push(`💰 واریزهای عقب‌افتاده (${toFaDigits(deposits.length)} نفر):`);
  if (deposits.length === 0) lines.push('  همه واریزها به‌موقع است.');
  for (const r of deposits) {
    const who = r.code ? `${r.name} (${r.code})` : r.name;
    lines.push(`  • ${who} — ${toFaDigits(r.months)} ماه — ${formatRial(r.owed)} ریال`);
  }
  if (deposits.length > 0) lines.push(`  جمع کسری واریز: ${formatRial(depositTotal)} ریال`);
  lines.push('');
  lines.push(`🏦 اقساط معوق وام‌ها (${toFaDigits(loans.length)} قسط):`);
  if (loans.length === 0) lines.push('  قسط معوقی نیست.');
  for (const r of loans) {
    lines.push(`  • ${r.borrower} — قسط ${toFaDigits(r.n)} (سررسید ${toFaDigits(r.dueLabel)}) — ${formatRial(r.amount)} ریال`);
  }
  if (loans.length > 0) lines.push(`  جمع معوق اقساط: ${formatRial(loanTotal)} ریال`);
  lines.push('');
  lines.push(`ماه جاری: ${JALALI_MONTHS[t.jm - 1]} ${toFaDigits(t.jy)}`);

  let text = lines.join('\n');
  if (text.length > REPORT_MAX_CHARS) text = `${text.slice(0, REPORT_MAX_CHARS)}\n…(ادامه در برنامه)`;
  return text;
}

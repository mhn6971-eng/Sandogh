/**
 * کیف پول و تاریخچهٔ تراکنش‌های عضو — دفتر یکپارچه با رعایت قوانین مالی:
 * - هر واریز = یک ردیف (واریزهای چندنوبتی جدا می‌مانند).
 * - واریزی / سود / وام / کسری «هرگز ادغام نمی‌شوند»؛ هر ردیف برچسب دستهٔ خودش را دارد.
 * - «ماندهٔ تراکمی» فقط از واریزها (و ماندهٔ پایه) جمع می‌شود؛ وام «بدهی» است و روی مانده اثر ندارد.
 * - سود و کسری هم با مبلغ جدا نشان داده می‌شوند (بدون اثر در ماندهٔ واریزی).
 */

import type { AppData, ISODate, Member } from './types';
import {
  compareYearMonth,
  dueOfMember,
  effectivePaidInstallments,
  ERA_START,
  isMonthOverdue,
  isProfitForfeited,
  loanInstallment,
  memberLoans,
  paidOfMember,
  shortageOf,
} from './calc';

export type LedgerKind = 'base' | 'deposit' | 'pending' | 'shortage' | 'profit' | 'loan_received' | 'loan_installment';

export interface LedgerRow {
  date: ISODate;
  year: number;
  month: number;
  kind: LedgerKind;
  label: string;
  amount: number;
  /** اثر در ماندهٔ تراکمی واریزها (فقط واریز تأییدشده + ماندهٔ پایه) */
  balanceDelta: number;
  balanceAfter: number;
  status: string;
}

export interface LedgerReport {
  member: Member;
  rows: LedgerRow[];
  totals: {
    base: number;
    deposits: number;
    pending: number;
    shortages: number;
    profit: number;
    loanReceived: number;
    loanInstallments: number;
  };
  /** ماندهٔ تراکمی = ماندهٔ پایه + واریزهای تأییدشده */
  balance: number;
}

const KIND_LABELS: Record<LedgerKind, string> = {
  base: 'ماندهٔ پایه تا پایان آبان ۱۴۰۵',
  deposit: 'واریز ماهانه (تأییدشده)',
  pending: 'واریز ماهانه (در انتظار بررسی)',
  shortage: 'کسری ماه (پرداخت‌نشده)',
  profit: 'سود قراردادی ماهانهٔ سهم‌ها',
  loan_received: 'دریافت وام (بدهی — بدون اثر در مانده)',
  loan_installment: 'پرداخت قسط وام',
};

function monthEnd(year: number, month: number): ISODate {
  // روز ۳۰ ماه (برای ترتیب‌بندی — تاریخ دقیقِ بدون سند تعیین نمی‌شود)
  return `${year}-${String(month).padStart(2, '0')}-30`;
}

export function memberLedger(data: AppData, member: Member, today: ISODate): LedgerReport {
  interface Raw {
    date: ISODate;
    year: number;
    month: number;
    kind: LedgerKind;
    label: string;
    amount: number;
    delta: number;
    status: string;
  }
  const raws: Raw[] = [];

  // ماندهٔ پایه
  if (member.baseUntilAban > 0) {
    raws.push({
      date: `${ERA_START.year}-08-30`,
      year: ERA_START.year,
      month: 8,
      kind: 'base',
      label: KIND_LABELS.base,
      amount: member.baseUntilAban,
      delta: member.baseUntilAban,
      status: '—',
    });
  }

  // واریزهای ماهانه — هر واریز یک ردیف
  for (const p of data.payments.filter((x) => x.memberId === member.id)) {
    const confirmed = p.review === 'confirmed';
    raws.push({
      date: p.depositDate ?? monthEnd(p.year, p.month),
      year: p.year,
      month: p.month,
      kind: confirmed ? 'deposit' : 'pending',
      label: `${KIND_LABELS[confirmed ? 'deposit' : 'pending']} — ${p.year}/${p.month}`,
      amount: p.amount,
      delta: confirmed ? p.amount : 0,
      status: confirmed ? 'تأییدشده' : p.review === 'rejected' ? 'برگشت‌خورده' : 'در انتظار بررسی',
    });
  }

  // کسری و سود ماهانه (از آذر ۱۴۰۵ تا ماه جاری)
  const todayJ = today.slice(0, 7); // برای سقف ماه
  let y: number = ERA_START.year;
  let m: number = ERA_START.month;
  while (`${y}-${String(m).padStart(2, '0')}` <= todayJ) {
    const due = dueOfMember(data.settings, member, y, m);
    const paid = paidOfMember(data.payments, member.id, y, m);
    const shortage = shortageOf(due, paid);
    if (shortage > 0) {
      raws.push({
        date: monthEnd(y, m),
        year: y,
        month: m,
        kind: 'shortage',
        label: `${KIND_LABELS.shortage} — ${y}/${m}`,
        amount: shortage,
        delta: 0,
        status: isMonthOverdue(today, y, m) ? 'عقب‌افتاده' : 'جاری',
      });
    }
    // فرمول دقیقاً مطابق calc.ts: سود ماهانهٔ هر سهم = (سود قراردادی ÷ کل سهم‌ها) ÷ profitMonths
    const totalShares = data.members.reduce((sum, mm) => sum + mm.shares, 0);
    const profitPerShare = totalShares > 0 ? Math.round(data.settings.totalContractualProfit / totalShares) : 0;
    const mps = data.settings.profitMonths > 0 ? Math.round(profitPerShare / data.settings.profitMonths) : 0;
    const profit = isProfitForfeited(data, member, y, m) ? 0 : mps * member.shares;
    if (profit > 0) {
      raws.push({
        date: monthEnd(y, m),
        year: y,
        month: m,
        kind: 'profit',
        label: `${KIND_LABELS.profit} — ${y}/${m}`,
        amount: profit,
        delta: 0,
        status: isProfitForfeited(data, member, y, m) ? 'صفر (عدم واریز)' : 'تعلق‌گرفته',
      });
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  // وام‌ها: دریافت + اقساط (بدون اثر در ماندهٔ واریزی)
  for (const loan of memberLoans(data, member.username)) {
    const disb = loan.disbursedAt ?? today;
    raws.push({
      date: disb,
      year: Number(disb.slice(0, 4)),
      month: Number(disb.slice(5, 7)),
      kind: 'loan_received',
      label: `${KIND_LABELS.loan_received} — ${loan.id}`,
      amount: loan.principal,
      delta: 0,
      status: 'بدهی',
    });
    for (const r of data.installmentReceipts.filter((x) => x.loanId === loan.id)) {
      const rdate = r.date ?? disb;
      raws.push({
        date: rdate,
        year: Number(rdate.slice(0, 4)),
        month: Number(rdate.slice(5, 7)),
        kind: 'loan_installment',
        label: `${KIND_LABELS.loan_installment} — ${loan.id}`,
        amount: r.amount,
        delta: 0,
        status: r.trackingNumber ? `فیش ${r.trackingNumber}` : 'فیش‌دار',
      });
    }
    // اقساط اعلامیِ بدون فیش (paidInstallments) — فقط در صورتی که رسید کمتر باشد
    const declared = loan.paidInstallments - effectivePaidInstallments(loan, data.installmentReceipts);
    for (let i = 0; i < declared; i += 1) {
      raws.push({
        date: monthEnd(Number(disb.slice(0, 4)), Number(disb.slice(5, 7))),
        year: Number(disb.slice(0, 4)),
        month: Number(disb.slice(5, 7)),
        kind: 'loan_installment',
        label: `قسط اعلامی (بدون فیش) — ${loan.id}`,
        amount: loanInstallment(loan),
        delta: 0,
        status: 'اعلامی',
      });
    }
  }

  raws.sort((a, b) => {
    const c = compareYearMonth(a.year, a.month, b.year, b.month);
    if (c !== 0) return c;
    return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  });

  let balance = 0;
  const rows: LedgerRow[] = raws.map((r) => {
    balance += r.delta;
    return {
      date: r.date,
      year: r.year,
      month: r.month,
      kind: r.kind,
      label: r.label,
      amount: r.amount,
      balanceDelta: r.delta,
      balanceAfter: balance,
      status: r.status,
    };
  });

  const sum = (k: LedgerKind) => rows.filter((r) => r.kind === k).reduce((s, r) => s + r.amount, 0);
  return {
    member,
    rows,
    totals: {
      base: sum('base'),
      deposits: sum('deposit'),
      pending: sum('pending'),
      shortages: sum('shortage'),
      profit: sum('profit'),
      loanReceived: sum('loan_received'),
      loanInstallments: sum('loan_installment'),
    },
    balance,
  };
}

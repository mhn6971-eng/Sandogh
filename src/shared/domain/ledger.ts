/**
 * کیف پول و تاریخچهٔ تراکنش‌های عضو — دفتر یکپارچه با رعایت قوانین مالی:
 * - هر واریز = یک ردیف (واریزهای چندنوبتی جدا می‌مانند).
 * - واریزی / سود / وام / کسری «هرگز ادغام نمی‌شوند»؛ هر ردیف برچسب دستهٔ خودش را دارد.
 * - «ماندهٔ تراکمی» فقط از واریزهای تأییدشده + ماندهٔ پایه جمع می‌شود؛ وام «بدهی» است و روی مانده اثر ندارد.
 * - همهٔ تاریخ‌ها شمسی؛ ردیف‌های ماهانه با «سال/ماه شمسی» برچسب می‌خورند (بدون تاریخ ساختگی میلادی).
 */

import type { AppData, ISODate, Member } from './types';
import {
  memberActiveInMonth,
  compareYearMonth,
  dueOfMember,
  effectivePaidInstallments,
  ERA_START,
  isMonthOverdue,
  isProfitForfeited,
  loanInstallment,
  memberLoans,
  monthlyProfitPool,
  paidOfMember,
  shortageOf,
} from './calc';
import { isoToJalali } from '@/shared/utils/jalali';
import { toFaDigits } from '@/shared/utils/format';

export type LedgerKind = 'base' | 'deposit' | 'pending' | 'shortage' | 'profit' | 'loan_received' | 'loan_installment';

export interface LedgerRow {
  /** تاریخ شمسی برای نمایش — مثال «۱۴۰۵/۰۹/۱۵» یا «۱۴۰۵/۱۰» برای ردیف‌های ماهانه */
  dateLabel: string;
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
  profit: 'سود تقسیمی ماهانهٔ سهم‌ها',
  loan_received: 'دریافت وام (بدهی — بدون اثر در مانده)',
  loan_installment: 'پرداخت قسط وام',
};

function jalaliMonthLabel(y: number, m: number): string {
  return toFaDigits(`${y}/${String(m).padStart(2, '0')}`);
}

export function memberLedger(data: AppData, member: Member, today: ISODate): LedgerReport {
  interface Raw {
    dateLabel: string;
    year: number;
    month: number;
    day: number;
    kind: LedgerKind;
    label: string;
    amount: number;
    delta: number;
    status: string;
  }
  const raws: Raw[] = [];

  // سقف ماه جاری — «شمسی به شمسی» (مقایسهٔ میلادی با شمسی = سال‌ها ردیف ساختگی!)
  const tj = isoToJalali(today);
  const todayKey = tj.jy * 12 + tj.jm;

  // ماندهٔ پایه
  if (member.baseUntilAban > 0) {
    raws.push({
      dateLabel: jalaliMonthLabel(ERA_START.year, 8),
      year: ERA_START.year,
      month: 8,
      day: 30,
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
    const pj = p.depositDate ? isoToJalali(p.depositDate) : { jy: p.year, jm: p.month, jd: 0 };
    raws.push({
      dateLabel: p.depositDate
        ? toFaDigits(`${pj.jy}/${String(pj.jm).padStart(2, '0')}/${String(pj.jd).padStart(2, '0')}`)
        : jalaliMonthLabel(p.year, p.month),
      year: p.year,
      month: p.month,
      day: pj.jd,
      kind: confirmed ? 'deposit' : 'pending',
      label: `${KIND_LABELS[confirmed ? 'deposit' : 'pending']} — ${p.year}/${p.month}`,
      amount: p.amount,
      delta: confirmed ? p.amount : 0,
      status: confirmed ? 'تأییدشده' : p.review === 'rejected' ? 'برگشت‌خورده' : 'در انتظار بررسی',
    });
  }

  // کسری و سود ماهانه (از آذر ۱۴۰۵ تا ماه جاری شمسی — فقط ماه‌های واقعی)
  let y: number = ERA_START.year;
  let m: number = ERA_START.month;
  // موتور سود: سود تقسیمی ماهانه = استخر ماه (خالصِ قسط‌های چرخه) ÷ کل سهم‌های فعالِ همان ماه
  let guard = 0;
  while (y * 12 + m <= todayKey && guard < 1200) {
    guard += 1;
    // بعد از ماه «اتمام عضویت و تسویه» نه مقرری هست نه سود
    const active = memberActiveInMonth(member, y, m);
    const due = active ? dueOfMember(data.settings, member, y, m) : 0;
    const paid = paidOfMember(data.payments, member.id, y, m);
    const shortage = shortageOf(due, paid);
    if (shortage > 0) {
      raws.push({
        dateLabel: jalaliMonthLabel(y, m),
        year: y,
        month: m,
        day: 30,
        kind: 'shortage',
        label: `${KIND_LABELS.shortage} — ${y}/${m}`,
        amount: shortage,
        delta: 0,
        status: isMonthOverdue(today, y, m) ? 'عقب‌افتاده' : 'جاری',
      });
    }
    // فرمول دقیقاً مطابق calc.ts: سود ماهانهٔ هر سهم = (سود قراردادی ÷ کل سهم‌ها) ÷ profitMonths
    const activeShares = data.members.filter((mm) => memberActiveInMonth(mm, y, m)).reduce((s2, mm) => s2 + mm.shares, 0);
    const profit =
      !active || isProfitForfeited(data, member, y, m, today)
        ? 0
        : Math.round((monthlyProfitPool(data.settings, y, m) * member.shares) / (activeShares || 1));
    if (profit > 0) {
      raws.push({
        dateLabel: jalaliMonthLabel(y, m),
        year: y,
        month: m,
        day: 30,
        kind: 'profit',
        label: `${KIND_LABELS.profit} — ${y}/${m}`,
        amount: profit,
        delta: 0,
        status: 'تعلق‌گرفته',
      });
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  // وام‌ها: دریافت + اقساط (بدون اثر در ماندهٔ واریزی) — تاریخ‌ها شمسی
  for (const loan of memberLoans(data, member.username)) {
    const disb = loan.disbursedAt ?? today;
    const dj = isoToJalali(disb);
    raws.push({
      dateLabel: toFaDigits(`${dj.jy}/${String(dj.jm).padStart(2, '0')}/${String(dj.jd).padStart(2, '0')}`),
      year: dj.jy,
      month: dj.jm,
      day: dj.jd,
      kind: 'loan_received',
      label: `${KIND_LABELS.loan_received} — ${loan.id}`,
      amount: loan.principal,
      delta: 0,
      status: 'بدهی',
    });
    for (const r of data.installmentReceipts.filter((x) => x.loanId === loan.id)) {
      const rdate = r.date ?? disb;
      const rj = isoToJalali(rdate);
      raws.push({
        dateLabel: toFaDigits(`${rj.jy}/${String(rj.jm).padStart(2, '0')}/${String(rj.jd).padStart(2, '0')}`),
        year: rj.jy,
        month: rj.jm,
        day: rj.jd,
        kind: 'loan_installment',
        label: `${KIND_LABELS.loan_installment} — ${loan.id}`,
        amount: r.amount,
        delta: 0,
        status: r.trackingNumber ? `فیش ${r.trackingNumber}` : 'فیش‌دار',
      });
    }
    // اقساط اعلامیِ بدون فیش (paidInstallments بیشتر از رسیدها)
    const declared = loan.paidInstallments - effectivePaidInstallments(loan, data.installmentReceipts);
    for (let i = 0; i < declared && i < 600; i += 1) {
      raws.push({
        dateLabel: jalaliMonthLabel(dj.jy, dj.jm),
        year: dj.jy,
        month: dj.jm,
        day: 1,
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
    return a.day - b.day;
  });

  let balance = 0;
  const rows: LedgerRow[] = raws.map((r) => {
    balance += r.delta;
    return {
      dateLabel: r.dateLabel,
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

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

export type LedgerKind = 'base' | 'deposit' | 'pending' | 'rejected' | 'shortage' | 'profit' | 'loan_received' | 'loan_installment';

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
  rejected: 'واریز ماهانه (برگشت‌خورده)',
  shortage: 'کسری ماه (پرداخت‌نشده)',
  profit: 'سود تقسیمی ماهانهٔ سهم‌ها',
  loan_received: 'دریافت وام (بدهی — بدون اثر در مانده)',
  loan_installment: 'پرداخت قسط وام',
};

function jalaliMonthLabel(y: number, m: number): string {
  return toFaDigits(`${y}/${String(m).padStart(2, '0')}`);
}

/**
 * دسته‌بندی ردیف‌های دفتر به ماه‌های شمسی (به ترتیب ورود — ردیف‌ها از قبل مرتب‌اند).
 * برای نمایش «تفکیک ماه به ماه» لیست تراکنش‌ها.
 */
export function groupLedgerByMonth<T extends { year: number; month: number }>(rows: T[]): { year: number; month: number; rows: T[] }[] {
  const groups: { year: number; month: number; rows: T[] }[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.year === r.year && last.month === r.month) {
      last.rows.push(r);
    } else {
      groups.push({ year: r.year, month: r.month, rows: [r] });
    }
  }
  return groups;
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
    const rejected = p.review === 'rejected';
    const pj = p.depositDate ? isoToJalali(p.depositDate) : { jy: p.year, jm: p.month, jd: 0 };
    raws.push({
      dateLabel: p.depositDate
        ? toFaDigits(`${pj.jy}/${String(pj.jm).padStart(2, '0')}/${String(pj.jd).padStart(2, '0')}`)
        : jalaliMonthLabel(p.year, p.month),
      year: p.year,
      month: p.month,
      day: pj.jd,
      // «برگشت‌خورده» نه سپرده است و نه «در انتظار بررسی» — فقط ردیفِ اطلاع‌رسانی با اثر صفر
      kind: confirmed ? 'deposit' : rejected ? 'rejected' : 'pending',
      label: `${KIND_LABELS[confirmed ? 'deposit' : rejected ? 'rejected' : 'pending']} — ${p.year}/${p.month}`,
      amount: p.amount,
      delta: confirmed ? p.amount : 0,
      status: confirmed ? 'تأییدشده' : rejected ? 'برگشت‌خورده' : 'در انتظار بررسی',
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


/* ============================================================
 * دفتر تراکنش‌های «موجودی کل» صندوق — با جزئیات و اثر هر ردیف
 * طبق مدل «دارایی صندوق» (تطبیق حساب):
 * مانده = پایهٔ اعضا + واریزهای تأییدشده + سودِ اقساط وصول‌شده − هزینه‌ها − اقساط بانکِ پرداخت‌شده
 * (وام‌های پرداختی «دارایی»‌اند و روی موجودی اثر ندارند؛ اصلِ قسط‌ها تبدیل دارایی است.)
 * ============================================================ */

export type FundLedgerKind = 'opening' | 'deposit' | 'pending' | 'rejected' | 'installment_profit' | 'expense' | 'bank_installment' | 'loan_given';

export interface FundLedgerRow {
  dateLabel: string;
  year: number;
  month: number;
  kind: FundLedgerKind;
  label: string;
  amount: number;
  balanceDelta: number;
  balanceAfter: number;
  status: string;
}

export interface FundLedgerReport {
  rows: FundLedgerRow[];
  totals: {
    opening: number;
    deposits: number;
    pending: number;
    profitCollected: number;
    expenses: number;
    bankPaid: number;
    loansGiven: number;
  };
  /** ماندهٔ موجودی کل = مطابق cashReconciliation.computed */
  balance: number;
}

const FUND_KIND_LABELS: Record<FundLedgerKind, string> = {
  opening: 'ماندهٔ اولیه — پایهٔ اعضا تا پایان آبان ۱۴۰۵',
  deposit: 'واریز ماهانه (تأییدشده)',
  pending: 'واریز ماهانه (در انتظار بررسی)',
  rejected: 'واریز ماهانه (برگشت‌خورده)',
  installment_profit: 'سودِ قسط وصول‌شده',
  expense: 'هزینهٔ صندوق',
  bank_installment: 'قسط وام بانک (پرداخت‌شده)',
  loan_given: 'وام پرداختی به عضو (دارایی — بدون اثر در موجودی)',
};

export function fundLedger(data: AppData, today: ISODate): FundLedgerReport {
  interface Raw {
    dateLabel: string;
    year: number;
    month: number;
    day: number;
    kind: FundLedgerKind;
    label: string;
    amount: number;
    delta: number;
    status: string;
  }
  const raws: Raw[] = [];
  const nameOf = (memberId: string) => data.members.find((mm) => mm.id === memberId)?.fullName ?? '—';
  const dayLabel = (iso: ISODate) => {
    const j = isoToJalali(iso);
    return toFaDigits(`${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`);
  };

  // ۱) ماندهٔ اولیه = پایهٔ اعضا
  const opening = data.members.reduce((sum, mm) => {
    const base = mm.baseUntilAban > 0 ? mm.baseUntilAban : mm.shares * data.settings.basePerShareUntilAban1405;
    return sum + base;
  }, 0);
  if (opening > 0) {
    raws.push({
      dateLabel: jalaliMonthLabel(ERA_START.year, 8),
      year: ERA_START.year,
      month: 8,
      day: 30,
      kind: 'opening',
      label: FUND_KIND_LABELS.opening,
      amount: opening,
      delta: opening,
      status: '—',
    });
  }

  // ۲) واریزهای اعضا — هر واریز یک ردیف
  for (const p of data.payments) {
    const confirmed = p.review === 'confirmed';
    const rejected = p.review === 'rejected';
    const pj = p.depositDate ? isoToJalali(p.depositDate) : { jy: p.year, jm: p.month, jd: 0 };
    raws.push({
      dateLabel: p.depositDate ? dayLabel(p.depositDate) : jalaliMonthLabel(p.year, p.month),
      year: pj.jy,
      month: pj.jm,
      day: pj.jd,
      // «برگشت‌خورده» نه سپرده است و نه «در انتظار بررسی» — فقط ردیفِ اطلاع‌رسانی با اثر صفر
      kind: confirmed ? 'deposit' : rejected ? 'rejected' : 'pending',
      label: `${FUND_KIND_LABELS[confirmed ? 'deposit' : rejected ? 'rejected' : 'pending']} — ${nameOf(p.memberId)} — ${p.year}/${p.month}`,
      amount: p.amount,
      delta: confirmed ? p.amount : 0,
      status: confirmed ? 'تأییدشده' : rejected ? 'برگشت‌خورده' : 'در انتظار بررسی',
    });
  }

  // ۳) سودِ اقساط وصول‌شده — فقط سود، مانده را رشد می‌دهد (اصلِ قسط = تبدیل دارایی)
  for (const l of data.loans) {
    const perProfit = l.installments > 0 ? l.profit / l.installments : 0;
    const receipts = data.installmentReceipts.filter((r) => r.loanId === l.id);
    // ردیف‌های سود باید روی‌هم دقیقاً = paidInstallments × سود هر قسط شوند (هماهنگ با «تطبیق حساب»)
    for (const r of receipts.slice(0, Math.max(0, l.paidInstallments))) {
      const rdate = r.date ?? l.disbursedAt ?? today;
      raws.push({
        dateLabel: dayLabel(rdate),
        year: isoToJalali(rdate).jy,
        month: isoToJalali(rdate).jm,
        day: isoToJalali(rdate).jd,
        kind: 'installment_profit',
        label: `${FUND_KIND_LABELS.installment_profit} — ${l.id} — ${l.borrowerName}`,
        amount: r.amount,
        delta: perProfit,
        status: r.trackingNumber ? `فیش ${r.trackingNumber}` : 'فیش‌دار',
      });
    }
    // اقساط اعلامیِ بدون فیش
    const declared = l.paidInstallments - Math.min(receipts.length, Math.max(0, l.paidInstallments));
    for (let i = 0; i < declared && i < 600; i += 1) {
      const ddate = l.disbursedAt ?? today;
      raws.push({
        dateLabel: dayLabel(ddate),
        year: isoToJalali(ddate).jy,
        month: isoToJalali(ddate).jm,
        day: isoToJalali(ddate).jd,
        kind: 'installment_profit',
        label: `سودِ قسط اعلامی (بدون فیش) — ${l.id} — ${l.borrowerName}`,
        amount: loanInstallment(l),
        delta: perProfit,
        status: 'اعلامی',
      });
    }
  }

  // ۴) هزینه‌ها
  for (const e of data.expenses) {
    const ej = e.date ? isoToJalali(e.date) : { jy: ERA_START.year, jm: ERA_START.month, jd: 0 };
    raws.push({
      dateLabel: e.date ? dayLabel(e.date) : jalaliMonthLabel(ej.jy, ej.jm),
      year: ej.jy,
      month: ej.jm,
      day: ej.jd,
      kind: 'expense',
      label: `${FUND_KIND_LABELS.expense} — ${e.title}`,
      amount: e.amount,
      delta: -e.amount,
      status: e.category || '—',
    });
  }

  // ۵) اقساط بانکِ پرداخت‌شده (طبق فهرست اقساط / ماه‌های پرداختی)
  {
    const n = data.settings.fundLoanMonths;
    const list = data.settings.fundLoanInstallments ?? [];
    for (let k = 0; k < n && k < 600; k += 1) {
      const entry = list[k];
      const due = entry ? entry.amount : data.settings.fundLoanMonthlyInstallment;
      const paid = entry ? entry.paid : k < data.settings.fundLoanPaidMonths;
      if (paid && due > 0) {
        const total = data.settings.fundLoanStartMonth - 1 + k;
        const y = data.settings.fundLoanStartYear + Math.floor(total / 12);
        const m = (total % 12) + 1;
        raws.push({
          dateLabel: jalaliMonthLabel(y, m),
          year: y,
          month: m,
          day: 30,
          kind: 'bank_installment',
          label: `${FUND_KIND_LABELS.bank_installment} — قسط ${toFaDigits(String(k + 1))}`,
          amount: due,
          delta: -due,
          status: entry ? 'فهرست اقساط' : 'ماه‌های پرداختی',
        });
      }
    }
  }

  // ۶) وام‌های پرداختی به اعضا — دارایی، بدون اثر در موجودی
  for (const l of data.loans) {
    const ddate = l.disbursedAt ?? today;
    raws.push({
      dateLabel: dayLabel(ddate),
      year: isoToJalali(ddate).jy,
      month: isoToJalali(ddate).jm,
      day: isoToJalali(ddate).jd,
      kind: 'loan_given',
      label: `${FUND_KIND_LABELS.loan_given} — ${l.id} — ${l.borrowerName}`,
      amount: l.principal,
      delta: 0,
      status: 'دارایی',
    });
  }

  raws.sort((a, b) => {
    const c = compareYearMonth(a.year, a.month, b.year, b.month);
    if (c !== 0) return c;
    return a.day - b.day;
  });

  let balance = 0;
  const rows: FundLedgerRow[] = raws.map((r) => {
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

  const sumKind = (k: FundLedgerKind, amountOf: (r: FundLedgerRow) => number = (r) => r.amount) =>
    rows.filter((r) => r.kind === k).reduce((s, r) => s + amountOf(r), 0);

  return {
    rows,
    totals: {
      opening: sumKind('opening'),
      deposits: sumKind('deposit'),
      pending: sumKind('pending'),
      profitCollected: sumKind('installment_profit', (r) => r.balanceDelta),
      expenses: sumKind('expense'),
      bankPaid: sumKind('bank_installment'),
      loansGiven: sumKind('loan_given'),
    },
    balance,
  };
}

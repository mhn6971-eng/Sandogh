/**
 * «از قلم افتادگی یا اشتباهات» — بررسی خودکار داده‌ها برای حسابدار و مدیر.
 *
 * این ماژول فقط می‌خواند و چیزی تغییر نمی‌دهد. هر مورد:
 * - ماه مربوط (شمسی) دارد تا بتوان ماه‌به‌ماه دنبالش رفت (یا null اگر تاریخ ثبت نشده باشد)،
 * - دسته (واریزی، وام، هزینه، مانده، داده) و شدت (خطا / هشدار / اطلاع) دارد،
 * - صفحهٔ اصلاح را نشان می‌دهد تا منبع اشتباه همان‌جا دیده و اصلاح شود.
 *
 * نکته: این بررسی‌ها «احتمال» اشتباه را نشان می‌دهند، نه قطعیت. مثلاً واریزی ثبت‌نشده ممکن است
 * واقعاً نرسیده باشد؛ تصمیم نهایی با حسابدار است.
 */

import type { AppData, Loan, Payment } from './types';
import { ERA_START, cashReconciliation, compareYearMonth, dueOfMember, loanInstallment, loanSchedule, memberActiveInMonth, paidOfMember, pendingOfMember } from './calc';
import { addJalaliMonths, isoToJalali, type ISODate } from '@/shared/utils/jalali';
import { formatRial, toFaDigits } from '@/shared/utils/format';

export type MistakeCategory = 'payment' | 'loan' | 'expense' | 'balance' | 'data';
export type MistakeSeverity = 'error' | 'warning' | 'info';
export type MistakeRoute = '/payments' | '/loans' | '/expenses' | '/balance' | '/settings';

export interface MistakeItem {
  id: string;
  category: MistakeCategory;
  severity: MistakeSeverity;
  /** ماه مربوط (شمسی)؛ null = تاریخ ثبت نشده */
  year: number | null;
  month: number | null;
  title: string;
  detail: string;
  /** مبلغ مرتبط (ریال)؛ null = ندارد */
  amount: number | null;
  /** صفحه‌ای که مورد در آن اصلاح می‌شود */
  route: MistakeRoute;
}

export const MISTAKE_CATEGORY_LABELS: Record<MistakeCategory, string> = {
  payment: 'واریزی',
  loan: 'وام و اقساط',
  expense: 'هزینه',
  balance: 'مانده',
  data: 'اطلاعات',
};

export const MISTAKE_SEVERITY_LABELS: Record<MistakeSeverity, string> = {
  error: 'خطا',
  warning: 'هشدار',
  info: 'اطلاع',
};

const SEVERITY_ORDER: Record<MistakeSeverity, number> = { error: 0, warning: 1, info: 2 };

function jalaliOf(iso: ISODate | null | undefined): { year: number; month: number } | null {
  if (!iso) return null;
  const d = isoToJalali(iso);
  return { year: d.jy, month: d.jm };
}

/** سررسید قسط n یک وام (شمسی) — همان قاعدهٔ calc: یک ماه پس از واریز وام */
function dueMonthOfInstallment(loan: Loan, n: number): { year: number; month: number } | null {
  if (!loan.disbursedAt || n < 1) return null;
  const d = addJalaliMonths(isoToJalali(loan.disbursedAt), n);
  return { year: d.jy, month: d.jm };
}

const clean = (s: string | null | undefined) => (s ?? '').trim();

export function findMistakes(data: AppData, today: ISODate): MistakeItem[] {
  const items: MistakeItem[] = [];
  const now = isoToJalali(today);
  const add = (item: Omit<MistakeItem, 'id'>, key: string) => {
    items.push({ ...item, id: `${item.category}:${key}` });
  };
  const memberIds = new Set(data.members.map((m) => m.id));
  const memberUsernames = new Set(data.members.map((m) => m.username.trim().toUpperCase()));

  /* ---------------- واریزی‌ها ---------------- */

  // ماه‌به‌ماه برای هر عضو: از شروع دوره تا ماه جاری
  let y: number = ERA_START.year;
  let m: number = ERA_START.month;
  while (compareYearMonth(y, m, now.jy, now.jm) <= 0) {
    const isPast = compareYearMonth(y, m, now.jy, now.jm) < 0;
    for (const member of data.members) {
      if (!memberActiveInMonth(member, y, m)) continue;
      const joined = jalaliOf(member.joinedAt);
      if (joined && compareYearMonth(y, m, joined.year, joined.month) < 0) continue;
      const due = dueOfMember(data.settings, member, y, m);
      if (due <= 0) continue;
      const paid = paidOfMember(data.payments, member.id, y, m);
      const pending = pendingOfMember(data.payments, member.id, y, m);
      const key = `${member.id}:${y}-${m}`;
      const who = `${member.code} ${member.fullName}`.trim();
      const base = { category: 'payment' as const, year: y, month: m, route: '/payments' as const };

      if (isPast && paid === 0 && pending === 0) {
        add({ ...base, severity: 'error', title: 'واریزی این ماه ثبت نشده', detail: `${who} — مقرر ماه ${formatMonthKey(y, m)} بدون واریز تأییدشده یا در انتظار.`, amount: due }, `missing:${key}`);
      } else if (isPast && paid > 0 && paid < due && pending === 0) {
        add({ ...base, severity: 'warning', title: 'واریزی ناقص', detail: `${who} — کمتر از مقرر؛ کسری ${formatRial(due - paid)}.`, amount: due - paid }, `short:${key}`);
      }
      if (pending > 0) {
        add({ ...base, severity: isPast ? 'warning' : 'info', title: 'واریزی هنوز تأیید نشده', detail: `${who} — در انتظار بررسی حسابدار.`, amount: pending }, `pending:${key}`);
      }
      if (paid > due) {
        add({ ...base, severity: 'warning', title: 'واریزی بیشتر از مقرر', detail: `${who} — ${formatRial(paid - due)} بیشتر از مقرر ماه؛ اشتباه تایپی (مثلاً یک صفر اضافه) ممکن است.`, amount: paid - due }, `over:${key}`);
      }
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  // واریزی‌هایی که عضو آن‌ها وجود ندارد یا مبلغشان نامعتبر است
  data.payments.forEach((p: Payment, i) => {
    if (!memberIds.has(p.memberId)) {
      add({ category: 'payment', severity: 'error', year: p.year, month: p.month, route: '/payments', title: 'واریزی بدون عضو', detail: `کد عضو «${p.memberId}» در فهرست اعضا نیست.`, amount: p.amount }, `orphan:${p.id || i}`);
    }
    if (!(p.amount > 0)) {
      add({ category: 'payment', severity: 'error', year: p.year, month: p.month, route: '/payments', title: 'مبلغ واریزی صفر یا منفی', detail: 'مبلغ این واریزی باید بیشتر از صفر باشد.', amount: p.amount }, `zero:${p.id || i}`);
    }
  });

  // احتمال ثبت دوباره: همان عضو، همان ماه، همان مبلغ
  const dupMonthly = new Map<string, Payment[]>();
  for (const p of data.payments) {
    if (p.review === 'rejected') continue;
    const k = `${p.memberId}|${p.year}|${p.month}|${p.amount}`;
    dupMonthly.set(k, [...(dupMonthly.get(k) ?? []), p]);
  }
  for (const [k, list] of dupMonthly) {
    if (list.length < 2) continue;
    const first = list[0];
    add({ category: 'payment', severity: 'warning', year: first.year, month: first.month, route: '/payments', title: 'احتمال ثبت دوباره', detail: `${toFaDigits(list.length)} واریزی با همان عضو، ماه و مبلغ (${formatRial(first.amount)}).`, amount: first.amount }, `dupm:${k}`);
  }

  // شماره پیگیری تکراری
  const byTracking = new Map<string, Payment[]>();
  for (const p of data.payments) {
    const t = clean(p.trackingNumber);
    if (!t) continue;
    byTracking.set(t, [...(byTracking.get(t) ?? []), p]);
  }
  for (const [t, list] of byTracking) {
    if (list.length < 2) continue;
    add({ category: 'payment', severity: 'error', year: list[0].year, month: list[0].month, route: '/payments', title: 'شماره پیگیری تکراری', detail: `شماره پیگیری «${t}» برای ${toFaDigits(list.length)} واریزی ثبت شده.`, amount: null }, `trk:${t}`);
  }

  /* ---------------- وام‌ها و فیش‌ها ---------------- */

  for (const loan of data.loans) {
    const disbursed = jalaliOf(loan.disbursedAt);
    const loanBase = { category: 'loan' as const, route: '/loans' as const };
    if (!(loan.principal > 0) || !(loan.installments > 0)) {
      add({ ...loanBase, severity: 'error', year: disbursed?.year ?? null, month: disbursed?.month ?? null, title: 'اصل یا تعداد اقساط وام ناقص', detail: `وام ${loan.id}: اصل ${formatRial(loan.principal)}، ${toFaDigits(loan.installments)} قسط.`, amount: loan.principal }, `incomplete:${loan.id}`);
    }
    if (!loan.disbursedAt) {
      add({ ...loanBase, severity: 'warning', year: null, month: null, title: 'تاریخ واریز وام ثبت نشده', detail: `وام ${loan.id} (${loan.borrowerName}): بدون تاریخ واریز سررسید اقساط محاسبه نمی‌شود.`, amount: loan.principal }, `nodate:${loan.id}`);
    }
    if (loan.borrowerType === 'member') {
      const u = clean(loan.memberUsername).toUpperCase();
      if (!u || !memberUsernames.has(u)) {
        add({ ...loanBase, severity: 'error', year: disbursed?.year ?? null, month: disbursed?.month ?? null, title: 'وام عضو به هیچ عضوی وصل نیست', detail: `وام ${loan.id} (${loan.borrowerName}) عضو صندوق است ولی کد عضو آن در فهرست نیست.`, amount: loan.principal }, `orphanloan:${loan.id}`);
      }
    }

    const receipts = data.installmentReceipts.filter((rc) => rc.loanId === loan.id);
    const total = receipts.reduce((s, rc) => s + rc.amount, 0);
    const inst = loanInstallment(loan);
    if (inst > 0) {
      const implied = Math.min(loan.installments, Math.floor(total / inst));
      if (implied < loan.paidInstallments) {
        const at = dueMonthOfInstallment(loan, loan.paidInstallments);
        add({ ...loanBase, severity: 'warning', year: at?.year ?? null, month: at?.month ?? null, title: 'قسط اعلامی بدون فیش کافی', detail: `وام ${loan.id}: ${toFaDigits(loan.paidInstallments)} قسط اعلام شده ولی جمع فیش‌ها فقط ${toFaDigits(implied)} قسط را پوشش می‌دهد. فیش جا افتاده یا شمار اشتباه است.`, amount: (loan.paidInstallments - implied) * inst }, `noreceipt:${loan.id}`);
      } else if (implied > loan.paidInstallments && loan.paidInstallments < loan.installments) {
        const last = receipts.filter((rc) => rc.date).map((rc) => jalaliOf(rc.date))[0] ?? null;
        add({ ...loanBase, severity: 'info', year: last?.year ?? null, month: last?.month ?? null, title: 'فیش‌ها بیشتر از شمار اعلامی', detail: `وام ${loan.id}: فیش‌ها ${toFaDigits(implied)} قسط را پوشش می‌دهند ولی ${toFaDigits(loan.paidInstallments)} قسط اعلام شده. شمار را به‌روز کنید.`, amount: (implied - loan.paidInstallments) * inst }, `overreceipt:${loan.id}`);
      }
    }
    if (loan.status === 'settled' && loan.paidInstallments < loan.installments) {
      add({ ...loanBase, severity: 'warning', year: disbursed?.year ?? null, month: disbursed?.month ?? null, title: 'تسویه‌شده ولی اقساط کامل نیست', detail: `وام ${loan.id} تسویه شده ولی ${toFaDigits(loan.paidInstallments)} از ${toFaDigits(loan.installments)} قسط ثبت شده.`, amount: null }, `settled:${loan.id}`);
    }
    if (loan.disbursedAt && (loan.status ?? 'active') === 'active') {
      const s = loanSchedule(loan, now.jy, now.jm, today);
      if (s.overdueAmount > 0) {
        add({ ...loanBase, severity: 'error', year: now.jy, month: now.jm, title: 'قسط معوق', detail: `وام ${loan.id} (${loan.borrowerName}): اقساط سررسیدشده و پرداخت‌نشده تا امروز.`, amount: s.overdueAmount }, `overdue:${loan.id}`);
      }
    }
  }

  const loanIds = new Set(data.loans.map((l) => l.id));
  const byReceiptTracking = new Map<string, number>();
  for (const rc of data.installmentReceipts) {
    const rj = jalaliOf(rc.date);
    const rBase = { category: 'loan' as const, route: '/loans' as const, year: rj?.year ?? null, month: rj?.month ?? null };
    if (!loanIds.has(rc.loanId)) {
      add({ ...rBase, severity: 'error', title: 'فیش قسط بدون وام', detail: `فیش ${rc.id} به وام «${rc.loanId}» وصل است که وجود ندارد.`, amount: rc.amount }, `rcorphan:${rc.id}`);
    }
    if (!(rc.amount > 0)) {
      add({ ...rBase, severity: 'error', title: 'مبلغ فیش صفر یا منفی', detail: `فیش ${rc.id} برای وام ${rc.loanId}.`, amount: rc.amount }, `rczero:${rc.id}`);
    }
    if (!rc.date) {
      add({ ...rBase, severity: 'warning', title: 'فیش بدون تاریخ', detail: `فیش ${rc.id} برای وام ${rc.loanId} تاریخ ندارد؛ ماه آن مشخص نیست.`, amount: rc.amount }, `rcnodate:${rc.id}`);
    }
    const t = clean(rc.trackingNumber);
    if (t) byReceiptTracking.set(t, (byReceiptTracking.get(t) ?? 0) + 1);
  }
  for (const [t, n] of byReceiptTracking) {
    if (n < 2) continue;
    add({ category: 'loan', severity: 'error', year: null, month: null, route: '/loans', title: 'شماره پیگیری فیش تکراری', detail: `شماره پیگیری «${t}» برای ${toFaDigits(n)} فیش ثبت شده.`, amount: null }, `rctrk:${t}`);
  }

  /* ---------------- هزینه‌ها ---------------- */

  const expenseSeen = new Map<string, number>();
  data.expenses.forEach((e, i) => {
    const ej = jalaliOf(e.date);
    const eBase = { category: 'expense' as const, route: '/expenses' as const, year: ej?.year ?? null, month: ej?.month ?? null };
    if (!(e.amount > 0)) {
      add({ ...eBase, severity: 'error', title: 'مبلغ هزینه صفر یا منفی', detail: `هزینهٔ «${e.title}».`, amount: e.amount }, `ezero:${e.id || i}`);
    }
    if (!e.date) {
      add({ ...eBase, severity: 'warning', title: 'هزینه بدون تاریخ', detail: `هزینهٔ «${e.title}» تاریخ ندارد.`, amount: e.amount }, `enodate:${e.id || i}`);
    }
    if (!clean(e.trackingNumber)) {
      add({ ...eBase, severity: 'info', title: 'هزینه بدون شماره پیگیری', detail: `هزینهٔ «${e.title}» بدون شماره پیگیری است.`, amount: e.amount }, `enotrk:${e.id || i}`);
    }
    const k = `${e.title.trim()}|${e.amount}|${e.date ?? ''}`;
    expenseSeen.set(k, (expenseSeen.get(k) ?? 0) + 1);
  });
  for (const [k, n] of expenseSeen) {
    if (n < 2) continue;
    const [title, amount, date] = k.split('|');
    const dj = jalaliOf(date || null);
    add({ category: 'expense', severity: 'warning', year: dj?.year ?? null, month: dj?.month ?? null, route: '/expenses', title: 'احتمال هزینهٔ تکراری', detail: `«${title}» با همان مبلغ و تاریخ ${toFaDigits(n)} بار ثبت شده.`, amount: Number(amount) }, `edup:${k}`);
  }

  /* ---------------- مانده و اطلاعات اعضا ---------------- */

  const rec = cashReconciliation(data, today);
  if (Math.abs(rec.diff) > 0) {
    add({ category: 'balance', severity: 'warning', year: now.jy, month: now.jm, route: '/balance', title: 'مغایرت تطبیق حساب', detail: 'ماندهٔ اعلامی با ماندهٔ محاسبه‌شده یکی نیست. جزئیات در «تطبیق حساب» دیده می‌شود.', amount: rec.diff }, 'diff');
  }

  const codes = new Map<string, number>();
  const usernames = new Map<string, number>();
  for (const member of data.members) {
    codes.set(member.code.trim().toUpperCase(), (codes.get(member.code.trim().toUpperCase()) ?? 0) + 1);
    usernames.set(member.username.trim().toUpperCase(), (usernames.get(member.username.trim().toUpperCase()) ?? 0) + 1);
    if (!(member.shares > 0)) {
      add({ category: 'data', severity: 'warning', year: null, month: null, route: '/settings', title: 'عضو بدون سهم', detail: `${member.code} ${member.fullName}: تعداد سهم صفر یا نامعتبر است؛ مقرر ماهانه‌اش صفر حساب می‌شود.`, amount: null }, `shares:${member.id}`);
    }
  }
  for (const [c, n] of codes) if (n > 1) add({ category: 'data', severity: 'error', year: null, month: null, route: '/settings', title: 'کد عضو تکراری', detail: `کد «${c}» برای ${toFaDigits(n)} عضو ثبت شده.`, amount: null }, `code:${c}`);
  for (const [u, n] of usernames) if (n > 1) add({ category: 'data', severity: 'error', year: null, month: null, route: '/settings', title: 'نام کاربری عضو تکراری', detail: `نام کاربری «${u}» برای ${toFaDigits(n)} عضو ثبت شده.`, amount: null }, `user:${u}`);

  return sortMistakes(items);
}

function formatMonthKey(y: number, m: number): string {
  return toFaDigits(`${y}/${String(m).padStart(2, '0')}`);
}

/** مرتب‌سازی: جدیدترین ماه اول، «بدون ماه» آخر؛ در هر ماه خطا قبل از هشدار و اطلاع */
export function sortMistakes(items: MistakeItem[]): MistakeItem[] {
  return [...items].sort((a, b) => {
    const ka = a.year === null || a.month === null ? -Infinity : a.year * 12 + a.month;
    const kb = b.year === null || b.month === null ? -Infinity : b.year * 12 + b.month;
    if (ka !== kb) return kb > ka ? 1 : -1;
    if (a.severity !== b.severity) return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    return a.title.localeCompare(b.title);
  });
}

/** شمارش به تفکیک شدت — برای خلاصهٔ بالای صفحه */
export function countBySeverity(items: MistakeItem[]): Record<MistakeSeverity, number> {
  const out: Record<MistakeSeverity, number> = { error: 0, warning: 0, info: 0 };
  for (const it of items) out[it.severity] += 1;
  return out;
}

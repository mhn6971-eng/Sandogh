// Audit trail for fund_state changes: pure functions (no I/O) so they can be tested.
// Each row records WHO (actor username + role), WHAT (collection + item id), and a SHORT
// summary. Values of settings and personal fields are never copied — only keys that changed.

// deno-lint-ignore no-explicit-any
export type Doc = Record<string, any>;

export type AuditOp = 'INSERT' | 'UPDATE' | 'DELETE';

export interface AuditRow {
  entity_table: string;
  entity_id: string;
  operation: AuditOp;
  old_data: Doc | null;
  new_data: Doc | null;
}

export const AUDITED_COLLECTIONS = [
  'members',
  'payments',
  'loans',
  'installmentReceipts',
  'expenses',
  'loanChecks',
  'balanceReviews',
] as const;

/** فقط تنظیماتی که به موجودی و محاسبهٔ صندوق مربوط‌اند ثبت می‌شوند (نه متن، رنگ، پوشه و…) */
export const REPORTED_SETTINGS = [
  'announcedAccountBalance',
  'bankBaseDate',
  'bankReconciled',
  'monthlyRateChanges',
  'plannedExpenseNextMonth',
  'monthlyRatePerShare',
  'basePerShareUntilAban1405',
  'totalContractualProfit',
  'profitMonths',
  'latePenaltyRialPerMonth',
  'defaultLoanProfitRate',
  'defaultLoanProfitRateOther',
  'fundLoanMonthlyInstallment',
  'fundLoanMonths',
  'fundLoanStartYear',
  'fundLoanStartMonth',
  'fundLoanPaidMonths',
  'fundLoanInstallments',
  'onLoanPrincipal',
  'onLoanMonths',
  'onLoanRatePercent',
  'onLoanInstallments',
] as const;

/** جداول/ردیف‌های غیرِ تغییرِ مالی (پیام، درخواست، ورود) هرگز در گزارش نمی‌آیند */
const EXCLUDED_TABLES = new Set(['fund_state.messages', 'fund_state.loanRequests', 'fund_state.session']);

/** آیا این ردیف در «ثبت تغییرات» نشان داده شود؟ (برای فیلتر ردیف‌های قدیمی هم استفاده می‌شود) */
export function isReportable(entityTable: string, newData: Doc | null, oldData: Doc | null): boolean {
  if (EXCLUDED_TABLES.has(entityTable)) return false;
  if (entityTable === 'fund_state.settings') {
    const changed: unknown = (newData ?? oldData)?.changed;
    return Array.isArray(changed) && changed.some((k) => (REPORTED_SETTINGS as readonly string[]).includes(String(k)));
  }
  return true;
}

/** فیلدهایی که با هر همگام‌سازی خودبه‌خود عوض می‌شوند و گزارش نمی‌شوند */
const NOISE_KEYS = new Set(['syncedAt', 'updatedAt', 'revision', 'created_at', 'updated_at']);

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** نام‌ها برای خلاصه: عضو (کد و نام) و وام (نام وام‌گیرنده و قرارداد) از داده‌های همین تغییر */
export interface Ctx {
  members: Map<string, Doc>;
  loans: Map<string, Doc>;
}

function buildCtx(before: Doc, after: Doc): Ctx {
  const members = new Map<string, Doc>();
  const loans = new Map<string, Doc>();
  for (const doc of [before, after]) {
    for (const m of itemsOf(doc, 'members').values()) members.set(String(m.id), m);
    for (const l of itemsOf(doc, 'loans').values()) loans.set(String(l.id), l);
  }
  return { members, loans };
}

function memberLabel(ctx: Ctx, memberId: unknown): string {
  const m = ctx.members.get(str(memberId));
  if (!m) return str(memberId);
  return `${str(m.code ?? m.username)} — ${str(m.fullName)}`;
}

function borrowerOf(ctx: Ctx, loanId: unknown): string {
  const l = ctx.loans.get(str(loanId));
  return l ? str(l.borrowerName ?? l.memberUsername) : '';
}

/** تعداد اقساط تیک‌خورده = دستی + فیش‌ها (هم‌ارز با منطق برنامه) */
export function paidOf(loan: Doc, receipts: Doc[]): number {
  const n = Number(loan.installments) || 0;
  const m = Number(loan.paidInstallments) || 0;
  const principal = Number(loan.principal) || 0;
  const profit = Number(loan.profit) || 0;
  if (n <= 0) return m;
  const inst = (principal + profit) / n;
  if (inst <= 0) return m;
  const sum = receipts
    .filter((r) => str(r.loanId) === str(loan.id))
    .reduce((s, r) => s + (Number(r.amount) || 0), 0);
  return Math.min(n, m + Math.floor(sum / inst));
}

/** فیش قسط: از کدام قسط به کدام قسط رسید (قبل و بعد از این تغییر) */
function receiptPaid(loanId: string, before: Doc, after: Doc): { from: number; to: number } | null {
  const bLoan = itemsOf(before, 'loans').get(loanId);
  const aLoan = itemsOf(after, 'loans').get(loanId);
  if (!bLoan && !aLoan) return null;
  const bReceipts = Array.isArray(before.installmentReceipts) ? (before.installmentReceipts as Doc[]) : [];
  const aReceipts = Array.isArray(after.installmentReceipts) ? (after.installmentReceipts as Doc[]) : [];
  const from = paidOf((bLoan ?? aLoan) as Doc, bReceipts);
  const to = paidOf((aLoan ?? bLoan) as Doc, aReceipts);
  return { from, to };
}

export function summarize(collection: string, item: Doc, ctx: Ctx = { members: new Map(), loans: new Map() }): string {
  switch (collection) {
    case 'members':
      return `عضو ${str(item.code ?? item.username)} — ${str(item.fullName)}`;
    case 'payments': {
      const date = item.depositDate ? ` · تاریخ واریز ${str(item.depositDate)}` : '';
      return `واریزی ${memberLabel(ctx, item.memberId)} · ${str(item.amount)} ریال · ${str(item.year)}/${str(item.month)}${date}`;
    }
    case 'loans': {
      const who = str(item.borrowerName ?? item.memberUsername);
      return `وام ${str(item.id)} · ${who} · اصل ${str(item.principal)} ریال · ${str(item.installments)} قسط · پرداخت‌شده ${str(item.paidInstallments)}`;
    }
    case 'installmentReceipts': {
      const who = borrowerOf(ctx, item.loanId);
      const date = item.date ? ` · تاریخ ${str(item.date)}` : '';
      const track = item.trackingNumber ? ` · پیگیری ${str(item.trackingNumber)}` : '';
      return `فیش قسط · وام ${str(item.loanId)}${who ? ` (${who})` : ''} · ${str(item.amount)} ریال${date}${track}`;
    }
    case 'expenses': {
      const date = item.date ? ` · ${str(item.date)}` : '';
      return `هزینه «${str(item.title)}» · ${str(item.amount)} ریال${date}`;
    }
    case 'loanChecks':
      return `چک وام · ${str(item.amount)} ریال`;
    case 'messages':
      return `پیام از ${str(item.fromMemberId ?? item.fromUsername ?? 'کاربر')}`;
    case 'loanRequests':
      return `درخواست وام · ${str(item.memberUsername)}`;
    case 'balanceReviews':
      return 'تأییدیهٔ بازبینی موجودی';
    default:
      return collection;
  }
}

function comparable(item: Doc): string {
  const copy: Doc = {};
  for (const k of Object.keys(item).sort()) if (!NOISE_KEYS.has(k)) copy[k] = item[k];
  return JSON.stringify(copy);
}

function changedKeys(before: Doc, after: Doc): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const out: string[] = [];
  for (const k of keys) {
    if (NOISE_KEYS.has(k)) continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out.push(k);
  }
  return out.sort();
}

function itemsOf(doc: Doc, collection: string): Map<string, Doc> {
  const map = new Map<string, Doc>();
  const list = Array.isArray(doc?.[collection]) ? (doc[collection] as Doc[]) : [];
  list.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const id = item.id !== undefined && item.id !== null ? String(item.id) : `${collection}#${index}`;
    map.set(id, item);
  });
  return map;
}

/** تفاوت دو نسخهٔ داده به ردیف‌های گزارش. actor = نام کاربری کسی که تغییر را ثبت کرد. */
export function diffFund(before: Doc, after: Doc, actor: string): AuditRow[] {
  const rows: AuditRow[] = [];
  const ctx = buildCtx(before, after);

  /** برای فیش قسط: شمارهٔ قسطی که این فیش پر کرد (از ... به ...) */
  const withPaid = (collection: string, item: Doc, summary: string): string => {
    if (collection !== 'installmentReceipts') return summary;
    const p = receiptPaid(str(item.loanId), before, after);
    if (!p || p.from === p.to) return summary;
    return `${summary} · قسط ${p.to} (از ${p.from} به ${p.to})`;
  };

  for (const collection of AUDITED_COLLECTIONS) {
    const prev = itemsOf(before, collection);
    const next = itemsOf(after, collection);
    for (const [id, item] of next) {
      const old = prev.get(id);
      if (!old) {
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'INSERT',
          old_data: null,
          new_data: { actor, summary: withPaid(collection, item, summarize(collection, item, ctx)) },
        });
      } else if (comparable(old) !== comparable(item)) {
        const changed = changedKeys(old, item);
        const nd: Doc = { actor, summary: withPaid(collection, item, summarize(collection, item, ctx)), changed };
        // وام: شمار قسط‌های دستی قبل و بعد
        if (collection === 'loans' && changed.includes('paidInstallments')) {
          nd.paid_from = Number(old.paidInstallments) || 0;
          nd.paid_to = Number(item.paidInstallments) || 0;
        }
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'UPDATE',
          old_data: { actor, summary: summarize(collection, old, ctx) },
          new_data: nd,
        });
      }
    }
    for (const [id, old] of prev) {
      if (!next.has(id)) {
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'DELETE',
          old_data: { actor, summary: withPaid(collection, old, summarize(collection, old, ctx)) },
          new_data: null,
        });
      }
    }
  }

  // تنظیمات مالی: نام کلیدهای تغییرکرده؛ برای مانده در حساب مبلغ قبل و بعد (دقیق، حتی ۱ ریال)
  const bs = (before.settings ?? {}) as Doc;
  const as = (after.settings ?? {}) as Doc;
  const keys = changedKeys(bs, as).filter((k) => (REPORTED_SETTINGS as readonly string[]).includes(k));
  if (keys.length > 0) {
    const nd: Doc = { actor, changed: keys };
    if (keys.includes('announcedAccountBalance')) {
      const from = Number(bs.announcedAccountBalance) || 0;
      const to = Number(as.announcedAccountBalance) || 0;
      const diff = to - from;
      nd.from = from;
      nd.to = to;
      nd.summary = `مانده در حساب از ${from} به ${to} ریال (تفاوت ${diff >= 0 ? '+' : ''}${diff})`;
    }
    rows.push({
      entity_table: 'fund_state.settings',
      entity_id: 'settings',
      operation: 'UPDATE',
      old_data: { actor },
      new_data: nd,
    });
  }

  return rows;
}

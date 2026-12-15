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

export function summarize(collection: string, item: Doc): string {
  switch (collection) {
    case 'members':
      return `عضو ${str(item.code ?? item.username)} — ${str(item.fullName)}`;
    case 'payments':
      return `واریزی ${str(item.memberId)} · ${str(item.amount)} ریال · ${str(item.year)}/${str(item.month)}`;
    case 'loans':
      return `وام ${str(item.memberUsername)} · ${str(item.principal)} ریال`;
    case 'installmentReceipts':
      return `فیش قسط · وام ${str(item.loanId)} · ${str(item.amount)} ریال`;
    case 'expenses':
      return `هزینه · ${str(item.amount)} ریال`;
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
          new_data: { actor, summary: summarize(collection, item) },
        });
      } else if (comparable(old) !== comparable(item)) {
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'UPDATE',
          old_data: { actor, summary: summarize(collection, old) },
          new_data: { actor, summary: summarize(collection, item), changed: changedKeys(old, item) },
        });
      }
    }
    for (const [id, old] of prev) {
      if (!next.has(id)) {
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'DELETE',
          old_data: { actor, summary: summarize(collection, old) },
          new_data: null,
        });
      }
    }
  }

  // تنظیمات مالی: فقط نام کلیدهای تغییرکرده (مقدار ثبت نمی‌شود)
  const bs = (before.settings ?? {}) as Doc;
  const as = (after.settings ?? {}) as Doc;
  const keys = changedKeys(bs, as).filter((k) => (REPORTED_SETTINGS as readonly string[]).includes(k));
  if (keys.length > 0) {
    rows.push({
      entity_table: 'fund_state.settings',
      entity_id: 'settings',
      operation: 'UPDATE',
      old_data: { actor },
      new_data: { actor, changed: keys },
    });
  }

  return rows;
}

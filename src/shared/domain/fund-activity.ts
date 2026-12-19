/**
 * «تراکنش صندوق» — تبدیل ردیف‌های تاریخچهٔ سرور به جملهٔ فارسی با تاریخ شمسی و ساعت (تهران).
 * فقط تغییرهای مبلغی: واریزی، فیش قسط، هزینه، وام، مانده در حساب.
 */

import { formatNumber, toFaDigits } from '@/shared/utils/format';
import { isoToJalali } from '@/shared/utils/jalali';

export const MONEY_TABLES: Record<string, string> = {
  'fund_state.payments': 'واریزی',
  'fund_state.installmentReceipts': 'فیش قسط',
  'fund_state.expenses': 'هزینه',
  'fund_state.loans': 'وام',
  'fund_state.settings': 'مانده صندوق',
};

export const OP_WORDS: Record<string, string> = {
  INSERT: 'ثبت شد',
  UPDATE: 'تغییر کرد',
  DELETE: 'حذف شد',
};

export interface ActivityRow {
  id: number;
  occurred_at: string;
  actor_name: string | null;
  actor_role: string | null;
  entity_table: string;
  operation: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface ActivityLine {
  id: number;
  when: string;
  actor: string;
  text: string;
  /** true اگر تغییر مانده در حساب بوده */
  isBalance: boolean;
}

/** آیا این ردیف از تغییرهای مبلغی صندوق است؟ (تنظیمات فقط وقتی مانده‌ی حساب عوض شده) */
/** فیلدهایی که تغییرشان مبلغ یا جابه‌جایی پول نیست (فقط در لاگ می‌ماند، در تراکنش صندوق نمی‌آید) */
const NON_MONEY_KEYS = ['receiptImage', 'receiptImageName', 'syncedAt', 'reviewedAt', 'notes'] as const;

export function isMoneyRow(row: ActivityRow): boolean {
  if (!(row.entity_table in MONEY_TABLES)) return false;
  if (row.entity_table === 'fund_state.settings') {
    const changed = (row.new_data as { changed?: unknown } | null)?.changed;
    return Array.isArray(changed) && changed.includes('announcedAccountBalance');
  }
  // ویرایشی که فقط فیلدهای غیرپولی (مثل تصویر فیش) عوض شده، تراکنش پولی نیست
  if (row.operation === 'UPDATE') {
    const changed = (row.new_data as { changed?: unknown } | null)?.changed;
    if (Array.isArray(changed) && changed.length > 0 && changed.every((k) => (NON_MONEY_KEYS as readonly string[]).includes(String(k)))) {
      return false;
    }
  }
  return true;
}

/** تاریخ و ساعت تهران: «۱۴۰۵/۰۹/۱۵ — ساعت ۱۰:۳۰» */
export function tehranWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const j = isoToJalali(`${get('year')}-${get('month')}-${get('day')}`);
  return `${toFaDigits(`${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`)} — ساعت ${toFaDigits(`${get('hour')}:${get('minute')}`)}`;
}

/** ارقام طولانی به‌صورت «۶۰٬۰۰۰٬۰۰۰ ریال» و بقیهٔ عددها فارسی */
export function faSummary(text: string): string {
  // تاریخ‌های میلادی ISO (YYYY-MM-DD) از سرور → شمسی؛ تاریخ‌ها بدون سه‌رقمی‌سازی
  const parts: string[] = [];
  let last = 0;
  const re = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    parts.push(formatPlain(text.slice(last, m.index)));
    const j = isoToJalali(`${m[1]}-${m[2]}-${m[3]}`);
    parts.push(toFaDigits(`${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`));
    last = m.index + m[0].length;
  }
  parts.push(formatPlain(text.slice(last)));
  return parts.join('');
}

function formatPlain(s: string): string {
  return s.replace(/\d+/g, (m) => {
    if (m.length >= 4) return toFaDigits(formatNumber(Number(m)).replace(/,/g, '٬'));
    return toFaDigits(m);
  });
}

export function activityLines(rows: ActivityRow[]): ActivityLine[] {
  return rows
    .filter(isMoneyRow)
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
    .map((row) => {
      const nd = (row.new_data ?? {}) as { summary?: string };
      const od = (row.old_data ?? {}) as { summary?: string };
      const base = nd.summary ?? od.summary ?? '';
      const kind = MONEY_TABLES[row.entity_table] ?? row.entity_table;
      const op = OP_WORDS[row.operation] ?? row.operation;
      const isBalance = row.entity_table === 'fund_state.settings';
      // اگر خلاصهٔ سرور از قبل با نوع شروع می‌شود، دوباره تکرار نمی‌شود
      const body = !base || base.startsWith(kind) ? base || kind : `${kind}: ${base}`;
      return {
        id: row.id,
        when: tehranWhen(row.occurred_at),
        actor: row.actor_name ?? 'نامشخص',
        text: `${faSummary(body)} — ${op}`,
        isBalance,
      };
    });
}

// ——— فید ساخت‌یافته برای صفحهٔ «تراکنش صندوق» ———

export type FeedKind = 'deposit' | 'withdrawal' | 'balance' | 'other';

export interface FeedItem {
  id: number;
  iso: string;
  /** سال و ماه شمسی برای گروه‌بندی و فیلتر */
  jy: number;
  jm: number;
  /** «۱۴۰۵/۰۹/۲۵ — ساعت ۱۸:۴۸» */
  when: string;
  kind: FeedKind;
  /** برچسب نوع: واریز، برداشت، مانده حساب، … */
  typeLabel: string;
  /** شرح کوتاه: «پرداخت قسط — قسط ۱۰» */
  title: string;
  /** «وام-05» یا null */
  loanId: string | null;
  borrower: string | null;
  /** مبلغ مطلق به ریال؛ برای تغییر مانده علامت در signedAmount است */
  amount: number | null;
  /** مبلغ با علامت (+ واریز، − برداشت، تفاوت مانده) */
  signedAmount: number | null;
  /** موجودی حساب صندوق بعد از این تراکنش (از آخرین مانده‌ی ثبت‌شده) */
  accountAfter: number | null;
  /** موجودی کل صندوق بعد از این تراکنش؛ null یعنی از لاگ قابل محاسبهٔ دقیق نیست */
  totalAfter: null;
  actor: string;
  op: string;
}

const toNum = (s: string | undefined) => (s === undefined ? null : Number(s));

/** خط تاریخ و ساعت تهران با اجزای جدا */
export function tehranParts(iso: string): { jy: number; jm: number; jd: number; hh: string; mm: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const j = isoToJalali(`${get('year')}-${get('month')}-${get('day')}`);
  return { jy: j.jy, jm: j.jm, jd: j.jd, hh: get('hour'), mm: get('minute') };
}

/** ردیف‌های مبلغی را به فیدِ ساخت‌یافته تبدیل می‌کند؛ جدیدترین اول. */
export function feedItems(rows: ActivityRow[]): FeedItem[] {
  const money = rows.filter(isMoneyRow);
  // مانده‌ی حساب: از قدیمی به جدید، تا برای هر ردیف «آخرین مانده ثبت‌شده» مشخص شود
  const asc = [...money].sort((a, b) => (a.occurred_at === b.occurred_at ? a.id - b.id : a.occurred_at.localeCompare(b.occurred_at)));
  const balanceEvents = asc
    .filter((r) => r.entity_table === 'fund_state.settings')
    .map((r) => {
      const nd = (r.new_data ?? {}) as { from?: number; to?: number };
      return { id: r.id, iso: r.occurred_at, from: typeof nd.from === 'number' ? nd.from : null, to: typeof nd.to === 'number' ? nd.to : null };
    })
    .filter((e) => e.to !== null);
  const firstFrom = balanceEvents.find((e) => e.from !== null)?.from ?? null;
  const accountAt = (id: number, iso: string): number | null => {
    let value: number | null = firstFrom;
    for (const e of balanceEvents) {
      if (e.iso < iso || (e.iso === iso && e.id <= id)) value = e.to;
    }
    return value;
  };

  return [...money]
    .sort((a, b) => (b.occurred_at === a.occurred_at ? b.id - a.id : b.occurred_at.localeCompare(a.occurred_at)))
    .map((row) => {
      const nd = (row.new_data ?? {}) as Record<string, unknown>;
      const od = (row.old_data ?? {}) as Record<string, unknown>;
      const summary = String(nd.summary ?? od.summary ?? '');
      const parts = tehranParts(row.occurred_at);
      const jy = parts?.jy ?? 0;
      const jm = parts?.jm ?? 0;
      const when = tehranWhen(row.occurred_at);
      const op = OP_WORDS[row.operation] ?? row.operation;
      const actor = row.actor_name ?? 'نامشخص';
      const base = { id: row.id, iso: row.occurred_at, jy, jm, when, actor, op, accountAfter: null as number | null, totalAfter: null };
      const amountOf = (s: string) => toNum(s.match(/(\d+) ریال/)?.[1]);
      const loanOf = (s: string) => s.match(/· وام ([^\s(·]+)/)?.[1] ?? s.match(/^وام ([^\s(·]+)/)?.[1] ?? null;
      const borrowerOf = (s: string) => s.match(/\(([^)]+)\)/)?.[1] ?? null;
      const installmentOf = (s: string) => toNum(s.match(/قسط (\d+) \(از/)?.[1]);
      const del = row.operation === 'DELETE';

      if (row.entity_table === 'fund_state.settings') {
        const from = typeof nd.from === 'number' ? nd.from : null;
        const to = typeof nd.to === 'number' ? nd.to : null;
        const diff = from !== null && to !== null ? to - from : null;
        return {
          ...base,
          kind: 'balance' as FeedKind,
          typeLabel: 'مانده حساب',
          title: from !== null && to !== null ? `مانده حساب از ${faSummary(String(from))} به ${faSummary(String(to))} ریال` : 'مانده حساب تغییر کرد (مبلغ ثبت نشده)',
          loanId: null,
          borrower: null,
          amount: diff !== null ? Math.abs(diff) : null,
          signedAmount: diff,
          accountAfter: accountAt(row.id, row.occurred_at),
        };
      }

      const amount = amountOf(summary) ?? toNum(String(nd.from ?? '')) ?? null;
      const loanId = loanOf(summary);
      const borrower = borrowerOf(summary);
      const table = row.entity_table;
      let kind: FeedKind = 'other';
      let typeLabel = 'تغییر';
      let title = summary || (MONEY_TABLES[table] ?? table);
      let signed: number | null = null;

      if (table === 'fund_state.payments') {
        const who = summary.replace(/^واریزی /, '').split(' · ')[0] ?? '';
        kind = del ? 'withdrawal' : 'deposit';
        typeLabel = del ? 'برداشت' : 'واریز';
        title = del ? `حذف واریز ${who}` : `واریز ${who}`;
        signed = amount === null ? null : del ? -amount : amount;
      } else if (table === 'fund_state.installmentReceipts') {
        const n = installmentOf(summary);
        kind = del ? 'withdrawal' : 'deposit';
        typeLabel = del ? 'برداشت' : 'واریز';
        title = (del ? 'حذف فیش قسط' : row.operation === 'UPDATE' ? 'ویرایش فیش قسط' : 'پرداخت قسط') + (n !== null ? ` - قسط ${n}` : ' - قسط ***');
        signed = amount === null ? null : del ? -amount : amount;
      } else if (table === 'fund_state.expenses') {
        const t = summary.match(/هزینه «([^»]*)»/)?.[1] ?? '';
        kind = del ? 'deposit' : 'withdrawal';
        typeLabel = del ? 'واریز' : 'برداشت';
        title = (del ? 'حذف هزینه' : row.operation === 'UPDATE' ? 'ویرایش هزینه' : 'هزینه') + (t ? ` «${t}»` : '');
        signed = amount === null ? null : del ? amount : -amount;
      } else if (table === 'fund_state.loans') {
        if (row.operation === 'INSERT') {
          kind = 'withdrawal';
          typeLabel = 'برداشت';
          title = 'صدور وام';
          signed = amount === null ? null : -amount;
        } else if (del) {
          kind = 'deposit';
          typeLabel = 'واریز';
          title = 'حذف وام';
          signed = amount === null ? null : amount;
        } else {
          const pf = typeof nd.paid_from === 'number' ? nd.paid_from : null;
          const pt = typeof nd.paid_to === 'number' ? nd.paid_to : null;
          title = pf !== null && pt !== null ? `ویرایش وام — شمار اقساط دستی از ${pf} به ${pt}` : 'ویرایش وام';
        }
      }

      return {
        ...base,
        kind,
        typeLabel,
        title,
        loanId,
        borrower,
        amount: amount === null ? null : Math.abs(amount),
        signedAmount: signed,
        accountAfter: accountAt(row.id, row.occurred_at),
      };
    });
}

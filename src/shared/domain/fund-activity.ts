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
export function isMoneyRow(row: ActivityRow): boolean {
  if (!(row.entity_table in MONEY_TABLES)) return false;
  if (row.entity_table === 'fund_state.settings') {
    const changed = (row.new_data as { changed?: unknown } | null)?.changed;
    return Array.isArray(changed) && changed.includes('announcedAccountBalance');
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

/**
 * ارسال به کانال بله (Bale) از طریق Bot API — https://tapi.bale.ai
 * توجه: مرورگر ممکن است به‌خاطر CORS اجازهٔ خواندن پاسخ را ندهد؛
 * در آن حالت درخواست با sendBeacon «بهترین تلاش» ارسال می‌شود (تأیید خوانده نمی‌شود).
 */

import { formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS } from '@/shared/utils/jalali';

export interface BaleTarget {
  token: string;
  channelId: string;
}

export interface BaleSendResult {
  ok: boolean;
  /** آیا پاسخ سرور تأیید شد؟ (false = فقط درخواست ارسال شد) */
  confirmed: boolean;
  /** نتیجه نامشخص (مثلاً قطعی اینترنت یا خطای ۵۰۲) — پیام ممکن است رسیده باشد */
  uncertain?: boolean;
  error?: string;
}

const API_BASE = 'https://tapi.bale.ai/bot';

export function baleConfigured(target: BaleTarget): boolean {
  return Boolean(target.token.trim() && target.channelId.trim());
}

function api(method: string, token: string): string {
  return `${API_BASE}${token.trim()}/${method}`;
}

/** متن ساده به کانال */
export async function sendBaleText(target: BaleTarget, text: string): Promise<BaleSendResult> {
  if (!baleConfigured(target)) return { ok: false, confirmed: false, error: 'توکن یا کانال بله در «تنظیمات» ثبت نشده است.' };
  try {
    const response = await fetch(api('sendMessage', target.token), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: target.channelId, text }),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (response.ok && body.ok !== false) return { ok: true, confirmed: true };
    // ۴۰۱/۴۰۳/۴۰۴ و… = خطای قطعی (پیام نرسیده)؛ ولی ۵۰۲/۴۲۹/پاسخ مبهم = ممکن است پیام رسیده باشد
    const definite = (response.status >= 400 && response.status < 500 && response.status !== 429) || (response.ok && body.ok === false);
    return {
      ok: false,
      confirmed: true,
      ...(definite ? {} : { uncertain: true }),
      error: body.description || `خطای بله (${response.status})`,
    };
  } catch {
    // CORS/شبکه — درخواست را بدون خواندن پاسخ می‌فرستیم
    try {
      if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const form = new FormData();
        form.append('chat_id', target.channelId);
        form.append('text', text);
        const sent = navigator.sendBeacon(api('sendMessage', target.token), form);
        return sent
          ? { ok: true, confirmed: false }
          : { ok: false, confirmed: false, uncertain: true, error: 'پاسخ قطعی از بله نرسید (مرورگر).' };
      }
    } catch {
      /* fallthrough */
    }
    return { ok: false, confirmed: false, uncertain: true, error: 'پاسخ قطعی از بله نرسید (اینترنت یا محدودیت مرورگر).' };
  }
}

/** فایل (مثلاً PDF خروجی) با توضیح به کانال */
export async function sendBaleDocument(
  target: BaleTarget,
  opts: { blob: Blob; filename: string; caption?: string },
): Promise<BaleSendResult> {
  if (!baleConfigured(target)) return { ok: false, confirmed: false, error: 'توکن یا کانال بله در «تنظیمات» ثبت نشده است.' };
  const form = new FormData();
  form.append('chat_id', target.channelId);
  form.append('document', new File([opts.blob], opts.filename, { type: opts.blob.type || 'application/pdf' }));
  if (opts.caption) form.append('caption', opts.caption);

  try {
    const response = await fetch(api('sendDocument', target.token), { method: 'POST', body: form });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (response.ok && body.ok !== false) return { ok: true, confirmed: true };
    // ۴۰۱/۴۰۳/۴۰۴ و… = خطای قطعی (پیام نرسیده)؛ ولی ۵۰۲/۴۲۹/پاسخ مبهم = ممکن است پیام رسیده باشد
    const definite = (response.status >= 400 && response.status < 500 && response.status !== 429) || (response.ok && body.ok === false);
    return {
      ok: false,
      confirmed: true,
      ...(definite ? {} : { uncertain: true }),
      error: body.description || `خطای بله (${response.status})`,
    };
  } catch {
    try {
      if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const sent = navigator.sendBeacon(api('sendDocument', target.token), form);
        return sent
          ? { ok: true, confirmed: false }
          : { ok: false, confirmed: false, uncertain: true, error: 'پاسخ قطعی از بله نرسید (مرورگر).' };
      }
    } catch {
      /* fallthrough */
    }
    return { ok: false, confirmed: false, uncertain: true, error: 'پاسخ قطعی از بله نرسید (اینترنت یا محدودیت مرورگر).' };
  }
}

/** ساختن متن یکنواخت پیام فیش/پرداخت — برای بله و اعلان داخل برنامه */
export function baleMessage(input: {
  memberName: string;
  username: string;
  year: number;
  month: number;
  amount: number;
  notes?: string;
}): string {
  return [
    `📩 فیش جدید — ${input.memberName} (${input.username})`,
    `ماه: ${JALALI_MONTHS[input.month - 1]} ${toFaDigits(input.year)}`,
    `مبلغ: ${formatRial(input.amount)}`,
    input.notes ? `توضیحات: ${input.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * پیام صادقانهٔ نتیجهٔ ارسال — «ارسال ناموفق» فقط وقتی گفته می‌شود که قطعی باشد.
 * (تجربهٔ کاربر: بعضی خطاها دروغین بودند و پیام در کانال می‌رسید.)
 */
export function baleSendOutcome(result: BaleSendResult): { title: string; message: string } {
  if (result.ok && result.confirmed) return { title: 'ارسال شد ✓', message: 'در کانال بله قرار گرفت.' };
  if (result.ok) return { title: 'ارسال شد', message: 'درخواست ارسال شد؛ اگر در کانال نیامد، کانال و اینترنت را بررسی کنید.' };
  if (result.uncertain)
    return {
      title: 'ارسال انجام شد؛ تأیید نرسید',
      message: `کانال بله را بررسی کنید — پیام ممکن است رسیده باشد. اگر نیامد، دوباره ارسال کنید.${result.error ? `\n(${result.error})` : ''}`,
    };
  return { title: 'ارسال ناموفق', message: result.error ?? 'ارسال ممکن نشد.' };
}

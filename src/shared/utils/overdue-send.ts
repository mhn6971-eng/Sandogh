/** ارسال دستی پیام معوقات (قسط‌های معوق + کسری واریز اعضا) — فقط به کانال «معوقات» بله */
import { buildDailyReportChunks } from '@/shared/domain/daily-report';
import type { AppData } from '@/shared/domain/types';
import { sendBaleText, type BaleSendResult, type BaleTarget } from '@/shared/utils/bale';
import type { ISODate } from '@/shared/utils/jalali';

/** پیام‌ها به‌ترتیب می‌روند؛ با اولین خطای قطعی متوقف می‌شود و همان خطا برمی‌گردد */
export async function sendOverdueReport(data: AppData, target: BaleTarget, today: ISODate): Promise<BaleSendResult> {
  let uncertain: BaleSendResult | null = null;
  let last: BaleSendResult = { ok: true, confirmed: true };
  for (const chunk of buildDailyReportChunks(data, today)) {
    last = await sendBaleText(target, chunk);
    if (!last.ok && !last.uncertain) return last;
    if (last.uncertain) uncertain = last;
  }
  return uncertain ?? last;
}

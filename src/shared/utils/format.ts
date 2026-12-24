/**
 * قالب‌بندی اعداد ریالی — ارقام فارسی با جداکنندهٔ کاما.
 */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** تبدیل ارقام لاتین به فارسی */
export function toFaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/** تبدیل ارقام فارسی/عربی به لاتین */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

/** عدد با جداکنندهٔ کاما و ارقام فارسی؛ مثال: ۹۱۵,۰۰۰,۰۰۰ */
export function formatNumber(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '−' : '';
  const abs = Math.abs(rounded).toString();
  const grouped = abs.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + toFaDigits(grouped);
}

/**
 * مبلغ به تومان به‌صورت خوانا — مثال: ۴ میلیون تومان · ۳۸ میلیون و ۳۲۵ هزار تومان
 */
export function formatTomanHuman(value: number): string {
  const sign = value < 0 ? '−' : '';
  const toman = Math.round(Math.abs(value) / 10);
  const parts: string[] = [];
  const billion = Math.floor(toman / 1_000_000_000);
  const million = Math.floor((toman % 1_000_000_000) / 1_000_000);
  const thousand = Math.floor((toman % 1_000_000) / 1_000);
  const rest = toman % 1_000;
  if (billion) parts.push(`${toFaDigits(billion)} میلیارد`);
  if (million) parts.push(`${toFaDigits(million)} میلیون`);
  if (thousand) parts.push(`${toFaDigits(thousand)} هزار`);
  if (rest) parts.push(toFaDigits(rest));
  if (parts.length === 0) parts.push('۰');
  return `${sign}${parts.join(' و ')} تومان`;
}

/** مبلغ ریالی همراه با واحد + معادل تومانی در خط زیر (برای همهٔ ارقام) */
export function formatRial(value: number): string {
  return `${formatNumber(value)} ریال\n${formatTomanHuman(value)}`;
}

/** درصد با یک رقم اعشار — «۱۲۵٫۴٪»؛ اعشار صفر نوشته نمی‌شود */
export function formatPercent(value: number): string {
  const text = value.toFixed(1).replace(/\.0$/, '');
  return `${toFaDigits(text === '-0' ? '0' : text).replace('.', '٫')}٪`;
}

/** فقط عدد ریالی (یک خط) — برای جاهایی که خط دوم جا ندارد */
export function formatRialOnly(value: number): string {
  return `${formatNumber(value)} ریال`;
}

/** خواندن مبلغ واردشده توسط کاربر؛ در صورت نامعتبر بودن null */
export function parseAmount(value: string): number | null {
  const cleaned = normalizeDigits(value).replace(/[,,\s]/g, '');
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** علامت منفی در متن مبلغ — هر شکل خط تیره، در هر جای متن (در متن راست‌به‌چپ ممکن است آخر بیفتد) */
export function hasMinus(value: string): boolean {
  return /[-−–]/.test(value);
}

/** خواندن مبلغی که صفر یا منفی هم می‌شود (ماندهٔ بانک)؛ در صورت نامعتبر بودن null */
export function parseSignedAmount(value: string): number | null {
  const digits = normalizeDigits(value).replace(/[-−–,،٬\s]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return hasMinus(value) && n !== 0 ? -n : n;
}

/** خواندن عدد صحیح مثبت (تعداد سهم) */
export function parsePositiveInt(value: string): number | null {
  const cleaned = normalizeDigits(value).replace(/[,,\s]/g, '');
  if (!cleaned || !/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * هستهٔ خالص ساخت PDF از یک تصویر (بدون DOM) — قابل تست در Node.
 * متن فارسی به‌صورت تصویر وفادار در PDF می‌نشیند (بدون به‌هم‌ریختگی حروف).
 */

// نسخهٔ ESM مستقیم: نسخهٔ node کتابخانه با باندل سرور (SSR) ناسازگار است
import { jsPDF } from 'jspdf/dist/jspdf.es.min.js';

/** حاشیه‌های صفحه (میلی‌متر) — هم در ساخت PDF و هم در محاسبهٔ ارتفاع هر صفحه استفاده می‌شود */
export const PDF_MARGINS = { x: 12, top: 11, bottom: 10 } as const;

export interface PdfImage {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
}

/**
 * استایل عکس‌برداری html-to-image — حتماً باید موقعیت مطلق ناحیهٔ خروجی (left:-10000)
 * بازنشانی شود وگرنه عکس داخل کادر سفید می‌افتد (PDF خالی!).
 */
/**
 * برنامه‌ریزی برش صفحه‌ها: هر برش دقیقاً روی «شکافِ» بین عناصر می‌افتد تا متن/ردیفی
 * بین دو کاغذ نیفتد. cutPoints = موقعیت پایین‌ترین لبهٔ عناصر (bottom) که از DOM خوانده می‌شود.
 */
export function planSlices(
  totalHeight: number,
  pageContentPx: number,
  cutPoints: number[],
  /** ردیف‌های عنوان ستون (TableHead) — بالای هر برشی که باشند، در آن صفحه تکرار می‌شوند */
  headers: { top: number; bottom: number }[] = [],
): { offset: number; height: number }[] {
  const MIN_SLICE = 120;
  const WINDOW = pageContentPx * 0.25;
  const gaps = [...new Set(cutPoints.map((c) => Math.round(c)).filter((c) => c > 0 && c < totalHeight))].sort((a, b) => a - b);
  const slices: { offset: number; height: number }[] = [];
  let pos = 0;
  let guard = 0;
  while (pos < totalHeight - 0.5 && guard < 500) {
    guard += 1;
    // هدرِ تکراریِ بالای این برش (کاملاً بالاتر از شروع آن) از فضای محتوای صفحه کم می‌شود
    const strip = headerForPage(headers, pos);
    const stripH = strip ? strip.bottom - strip.top : 0;
    const usable = Math.max(pageContentPx * 0.5, pageContentPx - stripH);
    let ideal = Math.min(pos + usable, totalHeight);
    // انتهای خیلی کوتاه را به همان صفحه می‌چسبانیم (صفحهٔ ۴ پیکسلی نسازیم) —
    // اما وقتی هدر تکراری دارد، فقط اگر کل مانده در ظرفیتِ بدونِ هدر جا می‌شود ادغام کن
    if (totalHeight - ideal > 0 && totalHeight - ideal < MIN_SLICE && (stripH === 0 || totalHeight - pos <= usable)) {
      ideal = totalHeight;
    }

    // نزدیک‌ترین شکاف امن به انتهای صفحه؛ اگر شکافی در پنجره نبود، برش روی خودِ ایده‌آل
    let cut = ideal;
    let bestDist = WINDOW + 1;
    for (const g of gaps) {
      if (g <= pos + MIN_SLICE) continue;
      if (g > pos + usable) continue;
      const d = Math.abs(g - ideal);
      if (d <= WINDOW && d < bestDist) {
        bestDist = d;
        cut = g;
      }
    }
    if (totalHeight - cut > 0 && totalHeight - cut < MIN_SLICE && (stripH === 0 || totalHeight - pos <= usable)) {
      cut = totalHeight;
    }

    slices.push({ offset: pos, height: cut - pos });
    pos = cut;
  }
  return slices.length ? slices : [{ offset: 0, height: totalHeight }];
}

/** عرض ناحیهٔ خروجی (exportAreaStyle) — عکس‌برداری و اندازه‌گیری باید همین عرض را داشته باشند */
export const CAPTURE_WIDTH_PX_EXPORT = 1120;

/**
 * سرستونی که باید بالای صفحهٔ شروع‌شده از offset تکرار شود؛ اگر همان بالای صفحه جدول تازه‌ای
 * شروع می‌شود (فقط عنوان کوتاهی بالایش است)، سرستون جدول قبلی تکرار نمی‌شود.
 */
export function headerForPage(headers: { top: number; bottom: number }[], offset: number): { top: number; bottom: number } | null {
  if (headers.some((h) => h.top >= offset - 1 && h.top <= offset + 60)) return null;
  let match: { top: number; bottom: number } | null = null;
  for (const h of headers) if (h.bottom <= offset + 0.5) match = h;
  return match;
}

/** حذف نقطه‌های برشی که از وسط یک ردیف می‌گذرند */
export function safeCutPoints(cutPoints: number[], rows: { top: number; bottom: number }[]): number[] {
  return cutPoints.filter((c) => !rows.some((r) => c > r.top + 1 && c < r.bottom - 1));
}

export function captureStyleFor(offset: number): Record<string, string> {
  // بدون filter/grayscale روی ریشه — «filter» داخل foreignObject برخی مرورگرها را سفید می‌کند؛
  // سیاه‌وسفیدسازی با پیکسل‌گردانی (desaturateInPlace) بعد از عکس‌برداری انجام می‌شود.
  return {
    position: 'static',
    left: 'auto',
    top: 'auto',
    right: 'auto',
    bottom: 'auto',
    width: `${CAPTURE_WIDTH_PX_EXPORT}px`,
    margin: '0',
    marginTop: `${-offset}px`,
  };
}

/**
 * شمارش نمونه‌های «جوهری» (غیرسفید) روی شبکهٔ پیکسل‌ها —
 * برای تشخیص عکس سفیدِ خراب (مرورگرهایی که بار اول خالی عکس می‌گیرند).
 * data = خروجی getImageData (RGBA)؛ stride = فاصلهٔ نمونه‌برداری به پیکسل.
 */
export function inkSampleCount(data: Uint8ClampedArray | number[], stride = 4): number {
  const step = Math.max(1, Math.floor(stride)) * 4;
  let count = 0;
  for (let i = 0; i + 2 < data.length; i += step) {
    if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) count += 1;
  }
  return count;
}

/** سیاه‌وسفید کردن پیکسل‌ها درجا (جایگزین پایدارِ filter: grayscale) */
export function desaturateInPlace(data: Uint8ClampedArray): void {
  for (let i = 0; i + 2 < data.length; i += 4) {
    const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i] = g;
    data[i + 1] = g;
    data[i + 2] = g;
  }
}

/**
 * ساخت PDF چندصفحه‌ای A4 از یک تصویر بلند.
 * هر صفحه یک برش عمودی از همان تصویر است؛ ساختار خروجی استاندارد و قابل‌بازشدن است.
 */
export function buildPdfFromImage(image: PdfImage): InstanceType<typeof jsPDF> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  // حاشیهٔ A4 — کم‌ولی‌کافی (برای صرفه‌جویی در کاغذ، محتوا لبه‌به‌لبهٔ کاغذ چاپ نمی‌شود)
  const MARGIN_X = PDF_MARGINS.x;
  const MARGIN_TOP = PDF_MARGINS.top;
  const MARGIN_BOTTOM = PDF_MARGINS.bottom;
  const printableW = pageWidth - MARGIN_X * 2;
  const printableH = pageHeight - MARGIN_TOP - MARGIN_BOTTOM;

  const imageHeight = (image.heightPx * printableW) / image.widthPx;

  let page = 0;
  while (page === 0 || imageHeight - page * printableH > 0.5) {
    if (page > 0) pdf.addPage();
    // هر صفحه پنجره‌ای از همان تصویر بلند است؛ داخل جعبهٔ قابل‌چاپ
    pdf.addImage(image.dataUrl, 'JPEG', MARGIN_X, MARGIN_TOP - page * printableH, printableW, imageHeight, undefined, 'FAST');
    page += 1;
    if (page > 400) break;
  }

  // شمارهٔ صفحه در حاشیهٔ پایین
  const api = pdf as unknown as {
    getNumberOfPages(): number;
    setPage(n: number): void;
    setFontSize(n: number): void;
    setTextColor(n: number): void;
    text(t: string, x: number, y: number, opts?: { align?: string }): void;
  };
  const total = api.getNumberOfPages();
  for (let i = 1; i <= total; i += 1) {
    api.setPage(i);
    api.setFontSize(8);
    api.setTextColor(130);
    api.text(`${i} / ${total}`, pageWidth / 2, pageHeight - 5, { align: 'center' });
  }

  return pdf;
}

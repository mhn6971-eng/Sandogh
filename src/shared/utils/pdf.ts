/**
 * خروجی PDF از روی عناصر صفحه (فقط وب).
 *
 * نسخهٔ ۵ — پایدار روی موبایل:
 * ۱) عرض عکس‌برداری همیشه CAPTURE_WIDTH_PX (کیفیت دسکتاپ) — روی گوشی متن کشیده/محو و خط‌های جدول ناپدید نمی‌شود.
 * ۲) عکس‌برداری تکه‌تکه به اندازهٔ هر صفحهٔ A4 — از حد مجاز بوم گوشی‌ها رد نمی‌شود (تصویر خراب/نیمه‌خالی نمی‌شود).
 * ۳) رندر با html-to-image (موتور خود مرورگر) — حروف فارسی درست به‌هم می‌پیوندند و راست‌به‌چپ درست است.
 * ۴) JPEG با کیفیت بالا (بدون فشرده‌سازی «سریع») — جدول‌ها و خط‌ها خوانا می‌مانند.
 * ۵) خروجی «سیاه‌وسفید» (grayscale) و همهٔ گزارش‌ها A4 «افقی»؛ تاریخ چاپ در سربرگ چپ و شمارهٔ صفحه در پابرگ چپ هر صفحه.
 */

import { jsPDF } from 'jspdf/dist/jspdf.es.min.js';

import { toFaDigits } from '@/shared/utils/format';
import { formatJalaliLong, todayISO } from '@/shared/utils/jalali';
import { CAPTURE_WIDTH_PX_EXPORT, PDF_MARGINS, captureStyleFor, desaturateInPlace, inkSampleCount, headerForPage, planSlices, safeCutPoints } from '@/shared/utils/pdf-core';

export interface PdfResult {
  url: string;
  filename: string;
}

/** عرض ثابت عکس‌برداری (پیکسل) — کیفیت خروجی روی همهٔ دستگاه‌ها یکسان */
const CAPTURE_WIDTH_PX = CAPTURE_WIDTH_PX_EXPORT;
/** ارتفاع محتوای هر صفحهٔ A4 با این عرض — داخل «جعبهٔ قابل‌چاپ» (حاشیه‌ها در PDF_MARGINS):
 *  افقی ≈ (210−21) × 1120/(297−24) ≈ 775px */
const PAGE_CONTENT_PX = ((210 - PDF_MARGINS.top - PDF_MARGINS.bottom) * CAPTURE_WIDTH_PX) / (297 - 2 * PDF_MARGINS.x);
const PIXEL_RATIO = 2;

export function resolveElement(element: unknown): HTMLElement | null {
  if (!element || typeof element !== 'object') return null;
  const maybe = element as { current?: unknown };
  const node = ((maybe as { current?: unknown }).current ?? element) as { nodeType?: number };
  if (node && node.nodeType === 1) return node as unknown as HTMLElement;
  return null;
}

/** ارتفاع کل محتوا وقتی عرض CAPTURE_WIDTH_PX باشد (اندازه‌گیری بیرون از صفحه) */
/** ارتفاع کل محتوا + نقاط امن برش (شکاف بین عناصر) + پهنای جدول + ردیف‌های عنوان ستون وقتی عرض CAPTURE_WIDTH_PX باشد */
function measureCapture(el: HTMLElement): {
  height: number;
  cutPoints: number[];
  headers: { top: number; bottom: number }[];
} {
  const wrapper = document.createElement('div');
  wrapper.style.cssText = `position:absolute;left:-99999px;top:0;width:${CAPTURE_WIDTH_PX}px;`;
  const clone = el.cloneNode(true) as HTMLElement;
  clone.style.width = `${CAPTURE_WIDTH_PX}px`;
  clone.style.position = 'static';
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);
  const height = Math.max(wrapper.scrollHeight, clone.getBoundingClientRect().height);

  // لبهٔ پایین هر عنصر کوچک/متوسط = شکاف امن برای برش صفحه (متنی بین دو کاغذ نمی‌افتد)
  const base = clone.getBoundingClientRect().top;
  const cutPoints: number[] = [];
  const rows: { top: number; bottom: number }[] = [];
  const all = clone.querySelectorAll('*');
  let contentBottom = 0;
  for (let i = 0; i < all.length; i += 1) {
    const r = all[i].getBoundingClientRect();
    contentBottom = Math.max(contentBottom, r.bottom - base);
    if (r.height >= 4 && r.height <= height * 0.7) cutPoints.push(r.bottom - base);
    // ردیف جدول/کادر: هیچ برشی نباید از وسط آن بگذرد (لبهٔ متنِ داخل ردیف، شکاف امن نیست)
    if (r.height >= 10 && r.height <= 240 && all[i].children.length >= 2 && getComputedStyle(all[i]).flexDirection === 'row') {
      rows.push({ top: r.top - base, bottom: r.bottom - base });
    }
  }

  // ردیف عنوان ستون‌ها (TableHead با نشان data-pdf-head) — برای تکرار در هر صفحهٔ PDF
  const headers: { top: number; bottom: number }[] = [];
  const heads = clone.querySelectorAll('[data-pdf-head]');
  for (let i = 0; i < heads.length; i += 1) {
    const r = heads[i].getBoundingClientRect();
    if (r.height >= 4) headers.push({ top: r.top - base, bottom: r.bottom - base });
  }
  headers.sort((a, b) => a.bottom - b.bottom);
  // عنوان بخش، سرستون و اولین ردیف با هم بمانند (عنوان تنها ته صفحه نماند)
  for (const h of headers) rows.push({ top: h.top - 30, bottom: h.bottom + 30 });

  document.body.removeChild(wrapper);
  // فاصلهٔ خالی ته ناحیه، صفحهٔ سفید اضافه نسازد
  return { height: contentBottom > 0 ? Math.min(height, contentBottom + 8) : height, cutPoints: safeCutPoints(cutPoints, rows), headers };
}

/** نوشتن متن فارسی در PDF — قلم‌های داخلی jsPDF فارسی ندارند، پس متن با قلم مرورگر عکس می‌شود */
function drawFaText(pdf: jsPDF, text: string, xMm: number, yMm: number): void {
  const heightPx = 48;
  const canvas = document.createElement('canvas');
  const font = '30px Vazirmatn, Tahoma, sans-serif';
  const probe = canvas.getContext('2d');
  if (!probe) return;
  probe.font = font;
  canvas.width = Math.ceil(probe.measureText(text).width) + 8;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.font = font;
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#555555';
  ctx.fillText(text, canvas.width - 4, heightPx / 2);
  const heightMm = 5;
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', xMm, yMm, (canvas.width / heightPx) * heightMm, heightMm);
}

/**
 * ساخت PDF چندصفحه‌ای از یک عنصر صفحه.
 * URL شیء (blob) برمی‌گرداند تا پیش‌نمایش درون‌برنامه‌ای و دانلود با همان خروجی کار کنند.
 */
export async function exportElementToPdf(element: unknown, filename: string): Promise<PdfResult> {
  if (typeof document === 'undefined') {
    throw new Error('خروجی PDF فقط در مرورگر در دسترس است.');
  }
  const el = resolveElement(element);
  if (!el) {
    throw new Error('ناحیهٔ خروجی هنوز آماده نیست؛ چند لحظه بعد دوباره تلاش کنید.');
  }

  const { height: totalHeight, cutPoints, headers } = measureCapture(el);

  const pageContentPx = PAGE_CONTENT_PX;
  // برش‌ها روی شکاف بین عناصر می‌افتند تا متن/ردیفی بین دو کاغذ نیفتد؛
  // اگر بالای برشی ردیف عنوان ستون باشد، همان هدر در ابتدای آن صفحه تکرار می‌شود
  const slices = planSlices(totalHeight, pageContentPx, cutPoints, headers);

  const { toCanvas } = await import('html-to-image');

  /** عکس‌برداری یک نوار از عنصر — با تکرار در صورت سفیدشدن (باگ شناخته‌شدهٔ WebKit) */
  const captureBand = async (
    offset: number,
    bandHeight: number,
  ): Promise<{ dataUrl: string; heightPx: number; blank: boolean } | null> => {
    const h = Math.round(bandHeight);
    if (h <= 0) return null;
    let canvas: HTMLCanvasElement | null = null;
    let blank = true;
    for (let attempt = 0; attempt < 3 && blank; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 80));
      canvas = await toCanvas(el, {
        width: CAPTURE_WIDTH_PX,
        height: h,
        pixelRatio: PIXEL_RATIO,
        backgroundColor: '#ffffff',
        skipFonts: false,
        // position/left بازنشانی می‌شوند وگرنه ناحیهٔ مطلقِ بیرون از دید → عکس/PDF سفید
        style: captureStyleFor(offset),
      });
      const probe = canvas.getContext('2d');
      if (probe) {
        blank = inkSampleCount(probe.getImageData(0, 0, canvas.width, canvas.height).data, 4) === 0;
      } else {
        blank = false;
      }
    }
    if (!canvas) return null;
    // خروجی «سیاه‌وسفید» (پیکسل‌گردانی — پایدارتر از filter در همهٔ مرورگرها)
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      desaturateInPlace(img.data);
      ctx.putImageData(img, 0, 0);
    }
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.9), heightPx: h, blank };
  };

  /** هدرِ جدولی که کاملاً بالای این برش قرار دارد — برای تکرار در ابتدای صفحهٔ PDF */
  const stripFor = (offset: number) => headerForPage(headers, offset);

  type BandImage = { dataUrl: string; heightPx: number };

  /**
   * بریدن نوار سرستون از عکسِ خودِ صفحهٔ اول — نوارِ عکس‌برداری‌شدهٔ مستقیم گاهی
   * در WebKit سفید درمی‌آید (باگ شناخته‌شده)؛ بریدن از صفحهٔ اول همیشه «جوهر» دارد.
   */
  const cropFromBand = async (band: BandImage, top: number, bottom: number): Promise<BandImage | null> => {
    try {
      const img = new Image();
      img.src = band.dataUrl;
      await img.decode();
      const sy = Math.round(top * PIXEL_RATIO);
      const h = Math.max(1, Math.round((bottom - top) * PIXEL_RATIO));
      if (sy < 0 || sy + h > img.height || img.width < 1) return null;
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, sy, img.width, h, 0, 0, img.width, h);
      return { dataUrl: c.toDataURL('image/jpeg', 0.95), heightPx: bottom - top };
    } catch {
      return null;
    }
  };

  const stripCache = new Map<number, BandImage | null>();
  const sliceImages: (BandImage & { strip: BandImage | null })[] = [];
  let anyInk = false;
  let page1Band: BandImage | null = null;
  for (const slice of slices) {
    const band = await captureBand(slice.offset, slice.height);
    if (!band) continue;
    if (!band.blank) anyInk = true;
    if (slice.offset === 0) page1Band = band;

    const stripHeader = stripFor(slice.offset);
    let strip: BandImage | null = null;
    if (stripHeader) {
      const key = Math.round(stripHeader.top);
      if (!stripCache.has(key)) {
        const cropped = page1Band ? await cropFromBand(page1Band, stripHeader.top, stripHeader.bottom) : null;
        stripCache.set(key, cropped ?? (await captureBand(stripHeader.top, stripHeader.bottom - stripHeader.top)));
      }
      strip = stripCache.get(key) ?? null;
    }
    sliceImages.push({ dataUrl: band.dataUrl, heightPx: band.heightPx, strip });
  }

  if (sliceImages.length === 0) {
    throw new Error('محتوایی برای خروجی PDF یافت نشد؛ صفحه را باز و دوباره تلاش کنید.');
  }
  if (!anyInk) {
    throw new Error(
      'عکس صفحه‌ها سفید ساخته شد (محدودیت مرورگر). برنامه را یک بار ببندید و دوباره باز کنید، سپس دوباره خروجی بگیرید.',
    );
  }

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  // حاشیهٔ استاندارد A4 — محتوا «متناسب کاغذ» و داخل جعبهٔ قابل‌چاپ
  const { x: MARGIN_X, top: MARGIN_TOP, bottom: MARGIN_BOTTOM } = PDF_MARGINS;
  const printableW = pageWidth - MARGIN_X * 2;
  const printableH = pageHeight - MARGIN_TOP - MARGIN_BOTTOM;

  sliceImages.forEach((slice, i) => {
    if (i > 0) pdf.addPage();
    let y = MARGIN_TOP;
    // تکرار ردیف عنوان ستون در ابتدای صفحه‌های ادامه — جدول در هر صفحه سرستون خودش را دارد
    if (slice.strip) {
      const stripDraw = (slice.strip.heightPx / pageContentPx) * printableH;
      pdf.addImage(slice.strip.dataUrl, 'JPEG', MARGIN_X, y, printableW, stripDraw);
      y += stripDraw;
    }
    // برش‌های کامل دقیقاً ارتفاع جعبهٔ قابل‌چاپ را پر می‌کنند؛ آخرین برش کوتاه‌تر، بدون کشیدگی
    const drawHeight = (slice.heightPx / pageContentPx) * printableH;
    pdf.addImage(slice.dataUrl, 'JPEG', MARGIN_X, y, printableW, drawHeight);
  });

  // تاریخ چاپ (سربرگ چپ) و شمارهٔ صفحه (پابرگ چپ) در هر صفحه
  const api = pdf as unknown as { getNumberOfPages(): number; setPage(n: number): void };
  const total = api.getNumberOfPages();
  const printed = `تاریخ چاپ: ${formatJalaliLong(todayISO())}`;
  for (let i = 1; i <= total; i += 1) {
    api.setPage(i);
    drawFaText(pdf, printed, MARGIN_X, 4);
    drawFaText(pdf, `صفحه ${toFaDigits(i)} از ${toFaDigits(total)}`, MARGIN_X, pageHeight - 8);
  }

  const blob = pdf.output('blob');
  return { url: URL.createObjectURL(blob), filename };
}

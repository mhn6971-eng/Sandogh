/**
 * خروجی PDF از روی عناصر صفحه (فقط وب).
 *
 * نسخهٔ ۵ — پایدار روی موبایل:
 * ۱) عرض عکس‌برداری همیشه ۹۰۰px (کیفیت دسکتاپ) — روی گوشی متن کشیده/محو و خط‌های جدول ناپدید نمی‌شود.
 * ۲) عکس‌برداری تکه‌تکه به اندازهٔ هر صفحهٔ A4 — از حد مجاز بوم گوشی‌ها رد نمی‌شود (تصویر خراب/نیمه‌خالی نمی‌شود).
 * ۳) رندر با html-to-image (موتور خود مرورگر) — حروف فارسی درست به‌هم می‌پیوندند و راست‌به‌چپ درست است.
 * ۴) JPEG با کیفیت بالا (بدون فشرده‌سازی «سریع») — جدول‌ها و خط‌ها خوانا می‌مانند.
 * ۵) خروجی «سیاه‌وسفید» (grayscale) و جهت صفحهٔ خودکار: جدول‌های پهن/بلند «افقی» چاپ می‌شوند.
 */

import { jsPDF } from 'jspdf/dist/jspdf.es.min.js';

import { PDF_MARGINS, captureStyleFor, desaturateInPlace, inkSampleCount, planSlices } from '@/shared/utils/pdf-core';

export interface PdfResult {
  url: string;
  filename: string;
}

/** عرض ثابت عکس‌برداری (پیکسل) — کیفیت خروجی روی همهٔ دستگاه‌ها یکسان */
const CAPTURE_WIDTH_PX = 1000;
/** ارتفاع محتوای هر صفحهٔ A4 با این عرض — داخل «جعبهٔ قابل‌چاپ» (حاشیه‌ها در PDF_MARGINS):
 *  عمودی ≈ (297−18) × 1000/(210−18) ≈ 1450px · افقی ≈ (210−18) × 1000/(297−18) ≈ 690px */
const PAGE_CONTENT_PX = ((297 - PDF_MARGINS.top - PDF_MARGINS.bottom) * CAPTURE_WIDTH_PX) / (210 - 2 * PDF_MARGINS.x);
const PIXEL_RATIO = 2;

export function resolveElement(element: unknown): HTMLElement | null {
  if (!element || typeof element !== 'object') return null;
  const maybe = element as { current?: unknown };
  const node = ((maybe as { current?: unknown }).current ?? element) as { nodeType?: number };
  if (node && node.nodeType === 1) return node as unknown as HTMLElement;
  return null;
}

/** ارتفاع کل محتوا وقتی عرض ۹۰۰px باشد (اندازه‌گیری بیرون از صفحه) */
/** ارتفاع کل محتوا + نقاط امن برش (شکاف بین عناصر) + پهنای جدول + ردیف‌های عنوان ستون وقتی عرض ۹۰۰px باشد */
function measureCapture(el: HTMLElement): {
  height: number;
  cutPoints: number[];
  maxCells: number;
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
  let maxCells = 0;
  const all = clone.querySelectorAll('*');
  for (let i = 0; i < all.length; i += 1) {
    const r = all[i].getBoundingClientRect();
    if (r.height >= 4 && r.height <= height * 0.7) cutPoints.push(r.bottom - base);
    // سطرهای جدول (چند فرزند کوتاه) → شمار ستون‌ها برای تشخیص «پهن» بودن
    const cells = all[i].children.length;
    if (cells >= 3 && cells <= 12 && r.height <= 240 && r.height >= 10) {
      if (cells > maxCells) maxCells = cells;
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

  document.body.removeChild(wrapper);
  return { height, cutPoints, maxCells, headers };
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

  const { height: totalHeight, cutPoints, maxCells, headers } = measureCapture(el);

  // جهت صفحه خودکار: جدول «پهن» (۵ ستون به بالا) افقی؛ محتوای دراز/باریک عمودی و چندصفحه‌ای
  const landscape = maxCells >= 5;
  // ارتفاع محتوای هر صفحه با جهت انتخابی — داخل جعبهٔ قابل‌چاپ
  const pageContentPx = landscape ? ((210 - PDF_MARGINS.top - PDF_MARGINS.bottom) * CAPTURE_WIDTH_PX) / (297 - 2 * PDF_MARGINS.x) : PAGE_CONTENT_PX;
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
  const stripFor = (offset: number): { top: number; bottom: number } | null => {
    let match: { top: number; bottom: number } | null = null;
    for (const h of headers) {
      if (h.bottom <= offset + 0.5) match = h;
    }
    return match;
  };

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

  const pdf = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  // حاشیهٔ استاندارد A4 — محتوا «متناسب کاغذ» و داخل جعبهٔ قابل‌چاپ
  const MARGIN_X = 12;
  const MARGIN_TOP = 10;
  const MARGIN_BOTTOM = 12;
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

  const blob = pdf.output('blob');
  return { url: URL.createObjectURL(blob), filename };
}

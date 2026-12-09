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

import { captureStyleFor, desaturateInPlace, inkSampleCount, planSlices } from '@/shared/utils/pdf-core';

export interface PdfResult {
  url: string;
  filename: string;
}

/** عرض ثابت عکس‌برداری (پیکسل) — کیفیت خروجی روی همهٔ دستگاه‌ها یکسان */
const CAPTURE_WIDTH_PX = 900;
/** ارتفاع محتوای هر صفحهٔ A4 با این عرض — داخل «جعبهٔ قابل‌چاپ» (با حاشیهٔ ۱۲/۱۰/۱۲ میلی‌متر):
 *  عمودی: (297−22) × 900/(210−24) ≈ 1330px · افقی: (210−22) × 900/(297−24) ≈ 620px */
const PAGE_CONTENT_PX = ((297 - 22) * CAPTURE_WIDTH_PX) / (210 - 24);
const PIXEL_RATIO = 2;

export function resolveElement(element: unknown): HTMLElement | null {
  if (!element || typeof element !== 'object') return null;
  const maybe = element as { current?: unknown };
  const node = ((maybe as { current?: unknown }).current ?? element) as { nodeType?: number };
  if (node && node.nodeType === 1) return node as unknown as HTMLElement;
  return null;
}

/** ارتفاع کل محتوا وقتی عرض ۹۰۰px باشد (اندازه‌گیری بیرون از صفحه) */
/** ارتفاع کل محتوا + نقاط امن برش (شکاف بین عناصر) + پهنای جدول وقتی عرض ۹۰۰px باشد */
function measureCapture(el: HTMLElement): { height: number; cutPoints: number[]; maxCells: number } {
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

  document.body.removeChild(wrapper);
  return { height, cutPoints, maxCells };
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

  const { height: totalHeight, cutPoints, maxCells } = measureCapture(el);

  // جهت صفحه خودکار: جدول «پهن» (۵ ستون به بالا) افقی؛ محتوای دراز/باریک عمودی و چندصفحه‌ای
  const landscape = maxCells >= 5;
  // ارتفاع محتوای هر صفحه با جهت انتخابی — داخل جعبهٔ قابل‌چاپ
  const pageContentPx = landscape ? ((210 - 22) * CAPTURE_WIDTH_PX) / (297 - 24) : PAGE_CONTENT_PX;
  // برش‌ها روی شکاف بین عناصر می‌افتند تا متن/ردیفی بین دو کاغذ نیفتد
  const slices = planSlices(totalHeight, pageContentPx, cutPoints);

  const { toCanvas } = await import('html-to-image');

  const sliceImages: { dataUrl: string; heightPx: number }[] = [];
  let anyInk = false;
  for (const slice of slices) {
    const sliceHeight = Math.round(slice.height);
    if (sliceHeight <= 0) continue;
    // رندر موتور خود مرورگر؛ viewBox برابر اندازهٔ صفحه → برش دقیقاً یک صفحه.
    // مرورگرهای WebKit/Safari بار اول عکس «سفید» برمی‌گردانند (باگ شناخته‌شده) —
    // عکس بررسی می‌شود و در صورت سفیدبودن، یک بار دیگر گرفته می‌شود.
    let canvas: HTMLCanvasElement | null = null;
    let blank = true;
    for (let attempt = 0; attempt < 3 && blank; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 80));
      canvas = await toCanvas(el, {
        width: CAPTURE_WIDTH_PX,
        height: sliceHeight,
        pixelRatio: PIXEL_RATIO,
        backgroundColor: '#ffffff',
        skipFonts: false,
        // position/left بازنشانی می‌شوند وگرنه ناحیهٔ مطلقِ بیرون از دید → عکس/PDF سفید
        style: captureStyleFor(slice.offset),
      });
      const probe = canvas.getContext('2d');
      if (probe) {
        blank = inkSampleCount(probe.getImageData(0, 0, canvas.width, canvas.height).data, 4) === 0;
      } else {
        blank = false;
      }
    }
    if (!canvas) continue;
    // خروجی «سیاه‌وسفید» (پیکسل‌گردانی — پایدارتر از filter در همهٔ مرورگرها)
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      desaturateInPlace(img.data);
      ctx.putImageData(img, 0, 0);
    }
    if (!blank) anyInk = true;
    sliceImages.push({ dataUrl: canvas.toDataURL('image/jpeg', 0.95), heightPx: sliceHeight });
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
    // برش‌های کامل دقیقاً ارتفاع جعبهٔ قابل‌چاپ را پر می‌کنند؛ آخرین برش کوتاه‌تر، بدون کشیدگی
    const drawHeight = (slice.heightPx / pageContentPx) * printableH;
    pdf.addImage(slice.dataUrl, 'JPEG', MARGIN_X, MARGIN_TOP, printableW, drawHeight);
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

/**
 * خروجی PDF از روی عناصر صفحه (فقط وب).
 *
 * نسخهٔ ۵ — پایدار روی موبایل:
 * ۱) عرض عکس‌برداری همیشه ۹۰۰px (کیفیت دسکتاپ) — روی گوشی متن کشیده/محو و خط‌های جدول ناپدید نمی‌شود.
 * ۲) عکس‌برداری تکه‌تکه به اندازهٔ هر صفحهٔ A4 — از حد مجاز بوم گوشی‌ها رد نمی‌شود (تصویر خراب/نیمه‌خالی نمی‌شود).
 * ۳) رندر با html-to-image (موتور خود مرورگر) — حروف فارسی درست به‌هم می‌پیوندند و راست‌به‌چپ درست است.
 * ۴) JPEG با کیفیت بالا (بدون فشرده‌سازی «سریع») — جدول‌ها و خط‌ها خوانا می‌مانند.
 */

import { jsPDF } from 'jspdf/dist/jspdf.es.min.js';

export interface PdfResult {
  url: string;
  filename: string;
}

/** عرض ثابت عکس‌برداری (پیکسل) — کیفیت خروجی روی همهٔ دستگاه‌ها یکسان */
const CAPTURE_WIDTH_PX = 900;
/** ارتفاع محتوای هر صفحهٔ A4 با این عرض: 900 × 297/210 ≈ 1273.7px */
const PAGE_CONTENT_PX = (CAPTURE_WIDTH_PX * 297) / 210;
const PIXEL_RATIO = 2;

export function resolveElement(element: unknown): HTMLElement | null {
  if (!element || typeof element !== 'object') return null;
  const maybe = element as { current?: unknown };
  const node = ((maybe as { current?: unknown }).current ?? element) as { nodeType?: number };
  if (node && node.nodeType === 1) return node as unknown as HTMLElement;
  return null;
}

/** ارتفاع کل محتوا وقتی عرض ۹۰۰px باشد (اندازه‌گیری بیرون از صفحه) */
function measureHeightAtWidth(el: HTMLElement): number {
  const wrapper = document.createElement('div');
  wrapper.style.cssText = `position:absolute;left:-99999px;top:0;width:${CAPTURE_WIDTH_PX}px;`;
  const clone = el.cloneNode(true) as HTMLElement;
  clone.style.width = `${CAPTURE_WIDTH_PX}px`;
  clone.style.position = 'static';
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);
  const height = Math.max(wrapper.scrollHeight, clone.getBoundingClientRect().height);
  document.body.removeChild(wrapper);
  return height;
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

  const totalHeight = measureHeightAtWidth(el);
  const sliceCount = Math.max(1, Math.ceil(totalHeight / PAGE_CONTENT_PX - 1e-6));

  const { toJpeg } = await import('html-to-image');

  const sliceImages: { dataUrl: string; heightPx: number }[] = [];
  for (let i = 0; i < sliceCount; i += 1) {
    const offset = i * PAGE_CONTENT_PX;
    const sliceHeight = Math.min(PAGE_CONTENT_PX, totalHeight - offset);
    // رندر موتور خود مرورگر؛ viewBox برابر اندازهٔ صفحه → برش دقیقاً یک صفحهٔ A4
    const dataUrl = await toJpeg(el, {
      width: CAPTURE_WIDTH_PX,
      height: Math.round(sliceHeight),
      pixelRatio: PIXEL_RATIO,
      backgroundColor: '#ffffff',
      quality: 0.95,
      skipFonts: false,
      style: {
        width: `${CAPTURE_WIDTH_PX}px`,
        margin: '0',
        marginTop: `${-offset}px`,
      },
    });
    sliceImages.push({ dataUrl, heightPx: sliceHeight });
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  sliceImages.forEach((slice, i) => {
    if (i > 0) pdf.addPage();
    // برش‌های کامل دقیقاً یک صفحه‌اند؛ آخرین برش کوتاه‌تر، با ارتفاع متناسب (بدون کشیدگی)
    const drawHeight = (slice.heightPx / PAGE_CONTENT_PX) * pageHeight;
    pdf.addImage(slice.dataUrl, 'JPEG', 0, 0, pageWidth, drawHeight);
  });

  const blob = pdf.output('blob');
  return { url: URL.createObjectURL(blob), filename };
}

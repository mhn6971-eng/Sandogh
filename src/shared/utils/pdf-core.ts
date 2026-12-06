/**
 * هستهٔ خالص ساخت PDF از یک تصویر (بدون DOM) — قابل تست در Node.
 * متن فارسی به‌صورت تصویر وفادار در PDF می‌نشیند (بدون به‌هم‌ریختگی حروف).
 */

// نسخهٔ ESM مستقیم: نسخهٔ node کتابخانه با باندل سرور (SSR) ناسازگار است
import { jsPDF } from 'jspdf/dist/jspdf.es.min.js';

export interface PdfImage {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
}

/**
 * ساخت PDF چندصفحه‌ای A4 از یک تصویر بلند.
 * هر صفحه یک برش عمودی از همان تصویر است؛ ساختار خروجی استاندارد و قابل‌بازشدن است.
 */
export function buildPdfFromImage(image: PdfImage): InstanceType<typeof jsPDF> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imageHeight = (image.heightPx * pageWidth) / image.widthPx;

  let heightLeft = imageHeight;
  let position = 0;

  pdf.addImage(image.dataUrl, 'JPEG', 0, position, pageWidth, imageHeight, undefined, 'FAST');
  heightLeft -= pageHeight;

  while (heightLeft > 0.5) {
    position = heightLeft - imageHeight;
    pdf.addPage();
    pdf.addImage(image.dataUrl, 'JPEG', 0, position, pageWidth, imageHeight, undefined, 'FAST');
    heightLeft -= pageHeight;
  }

  return pdf;
}

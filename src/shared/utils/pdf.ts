/**
 * ساخت خروجی PDF از محتوای صفحه (نسخهٔ وب/PWA).
 * متن فارسی به‌صورت تصویر وفادار در PDF می‌نشیند (بدون به‌هم‌ریختگی حروف).
 */

import html2canvas from 'html2canvas';
// نسخهٔ ESM مستقیم: نسخهٔ node کتابخانه با باندل سرور (SSR) ناسازگار است
import { jsPDF } from 'jspdf/dist/jspdf.es.min.js';

export async function exportElementToPdf(element: HTMLElement, filename: string): Promise<void> {
  const canvas = await html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    logging: false,
  });

  const image = canvas.toDataURL('image/jpeg', 0.95);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imageHeight = (canvas.height * pageWidth) / canvas.width;

  let heightLeft = imageHeight;
  let position = 0;

  pdf.addImage(image, 'JPEG', 0, position, pageWidth, imageHeight, undefined, 'FAST');
  heightLeft -= pageHeight;

  while (heightLeft > 0.5) {
    position = heightLeft - imageHeight;
    pdf.addPage();
    pdf.addImage(image, 'JPEG', 0, position, pageWidth, imageHeight, undefined, 'FAST');
    heightLeft -= pageHeight;
  }

  pdf.save(filename);
}

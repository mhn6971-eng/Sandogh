/**
 * ساخت خروجی PDF از محتوای صفحه (نسخهٔ وب/PWA).
 * - عکس‌برداری مطمئن: ناحیهٔ خروجیِ خارج از صفحه موقتاً در دید قرار می‌گیرد تا خالی نیفتد.
 * - باز شدن PDF در تب جدید + دانلود به‌عنوان پشتیبان.
 */

import html2canvas from 'html2canvas';

import { buildPdfFromImage } from './pdf-core';

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export async function exportElementToPdf(element: HTMLElement, filename: string): Promise<void> {
  // اگر ناحیهٔ خروجی خارج از صفحه باشد، موقتاً در دید قرار می‌گیرد (html2canvas ناحیهٔ دور از صفحه را خالی برمی‌دارد)
  const rect = element.getBoundingClientRect();
  const wasOffscreen = rect.left < -100 || rect.top < -100;
  const previousStyle = element.getAttribute('style') ?? null;

  if (wasOffscreen) {
    element.style.position = 'fixed';
    element.style.left = '0';
    element.style.top = '0';
    element.style.zIndex = '3000';
    element.style.background = '#ffffff';
    await nextFrame();
    await nextFrame();
  }

  let canvas: HTMLCanvasElement;
  try {
    canvas = await html2canvas(element, {
      scale: 2,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
      allowTaint: true,
      scrollX: 0,
      scrollY: 0,
      windowWidth: Math.max(element.scrollWidth, 800),
    });
  } finally {
    if (wasOffscreen) {
      if (previousStyle === null) element.removeAttribute('style');
      else element.setAttribute('style', previousStyle);
    }
  }

  if (!canvas.width || !canvas.height) {
    throw new Error('capture is empty');
  }

  const pdf = buildPdfFromImage({
    dataUrl: canvas.toDataURL('image/jpeg', 0.95),
    widthPx: canvas.width,
    heightPx: canvas.height,
  });

  // اول در تب جدید باز می‌شود؛ اگر پنجرهٔ بازشو مسدود شد، دانلود می‌شود
  try {
    const blob = pdf.output('blob');
    const url = URL.createObjectURL(blob);
    const opened = window.open(url, '_blank');
    if (!opened) {
      pdf.save(filename);
    }
    // آزادسازی حافظهٔ blob پس از مدتی
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    pdf.save(filename);
  }
}

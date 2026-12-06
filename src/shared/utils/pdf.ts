/**
 * ساخت خروجی PDF از محتوای صفحه (نسخهٔ وب/PWA).
 * - عکس‌برداری مطمئن: ناحیهٔ خروجیِ خارج از صفحه موقتاً در دید قرار می‌گیرد تا خالی نیفتد؛
 *   اگر عکس‌برداری با scale=2 شکست خورد، با scale=1 دوباره تلاش می‌شود.
 * - باز شدن PDF: اول تب جدید، سپس دانلود، و در نهایت هدایت همین صفحه — تا همیشه خروجی دیده شود.
 */

import html2canvas from 'html2canvas';

import { buildPdfFromImage } from './pdf-core';

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

async function captureElement(element: HTMLElement): Promise<HTMLCanvasElement> {
  try {
    return await html2canvas(element, {
      scale: 2,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
      allowTaint: true,
      scrollX: 0,
      scrollY: 0,
    });
  } catch {
    // در دستگاه‌های ضعیف، scale کوچک‌تر حافظهٔ کمتری می‌خواهد
    return await html2canvas(element, {
      scale: 1,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
      allowTaint: true,
      scrollX: 0,
      scrollY: 0,
    });
  }
}

export async function exportElementToPdf(element: HTMLElement, filename: string): Promise<void> {
  // اگر ناحیهٔ خروجی خارج از صفحه باشد، موقتاً در دید قرار می‌گیرد
  // (html2canvas ناحیهٔ دور از صفحه را گاهی خالی برمی‌دارد)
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
    canvas = await captureElement(element);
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

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);

  // ۱) باز کردن در تب جدید
  let opened = false;
  try {
    opened = window.open(url, '_blank') !== null;
  } catch {
    opened = false;
  }

  // ۲) دانلود با نام فایل (پشتیبان)
  if (!opened) {
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      // ۳) آخرین راه: هدایت همین صفحه به PDF تا حتماً دیده شود
      window.location.href = url;
    }
  }

  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

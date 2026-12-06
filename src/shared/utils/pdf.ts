/**
 * ساخت خروجی PDF از محتوای صفحه (نسخهٔ وب/PWA).
 * - عکس‌برداری مطمئن: ناحیهٔ خروجیِ خارج از صفحه موقتاً در دید قرار می‌گیرد تا خالی نیفتد؛
 *   اگر عکس‌برداری با scale=2 شکست خورد، با scale=1 دوباره تلاش می‌شود.
 * - نتیجه به‌صورت URL برگردانده می‌شود تا در «پیش‌نمایش داخل برنامه» نمایش داده شود
 *   (باز شدن تب/دانلود در بعضی مرورگرهای داخلی کار نمی‌کند؛ iframe همیشه جواب می‌دهد).
 */

import html2canvas from 'html2canvas';

import { buildPdfFromImage } from './pdf-core';

export interface PdfResult {
  url: string;
  filename: string;
}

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

function resolveElement(element: unknown): HTMLElement {
  const el = element as HTMLElement | null | undefined;
  if (el && typeof el.getBoundingClientRect === 'function' && typeof el.setAttribute === 'function') {
    return el;
  }
  throw new Error('گره DOM محتوا پیدا نشد (ref)');
}

export async function exportElementToPdf(element: unknown, filename: string): Promise<PdfResult> {
  const target = resolveElement(element);

  // اگر ناحیهٔ خروجی خارج از صفحه باشد، موقتاً در دید قرار می‌گیرد
  // (html2canvas ناحیهٔ دور از صفحه را گاهی خالی برمی‌دارد)
  const rect = target.getBoundingClientRect();
  const wasOffscreen = rect.left < -100 || rect.top < -100;
  const previousStyle = target.getAttribute('style') ?? null;

  if (wasOffscreen) {
    target.style.position = 'fixed';
    target.style.left = '0';
    target.style.top = '0';
    target.style.zIndex = '3000';
    target.style.background = '#ffffff';
    await nextFrame();
    await nextFrame();
  }

  let canvas: HTMLCanvasElement;
  try {
    canvas = await captureElement(target);
  } finally {
    if (wasOffscreen) {
      if (previousStyle === null) target.removeAttribute('style');
      else target.setAttribute('style', previousStyle);
    }
  }

  if (!canvas.width || !canvas.height) {
    throw new Error('عکس‌برداری از محتوا خالی بود');
  }

  const pdf = buildPdfFromImage({
    dataUrl: canvas.toDataURL('image/jpeg', 0.95),
    widthPx: canvas.width,
    heightPx: canvas.height,
  });

  const blob = pdf.output('blob');
  const url = URL.createObjectURL(blob);
  return { url, filename };
}

/**
 * آزمون ساختار PDF (بدون مرورگر) — اجرا: npx tsx tests/pdf.test.ts
 * نتیجه در /tmp/sandogh-pdf-test*.pdf نوشته می‌شود تا با pypdf هم باز شدنش بررسی شود.
 */

/// <reference types="node" />

import { writeFileSync } from 'node:fs';

import { buildPdfFromImage, captureStyleFor } from '../src/shared/utils/pdf-core';

// یک JPEG کوچک و معتبر (۱×۱) برای تست
const TINY_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==';

let failures = 0;
function check(name: string, ok: boolean): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✅' : '❌'} ${name}`);
}

function pdfChecks(label: string, bytes: Buffer, expectedPages: number): void {
  const text = bytes.toString('latin1');
  check(`${label}: شروع با %PDF`, text.startsWith('%PDF-'));
  check(`${label}: پایان با %%EOF`, text.trimEnd().endsWith('%%EOF'));
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  check(`${label}: تعداد صفحات ${expectedPages}`, pages === expectedPages);
}

console.log('━━━━ آزمون ساخت PDF ━━━━');

// ۱) تصویر کوتاه → یک صفحه
const one = buildPdfFromImage({ dataUrl: TINY_JPEG, widthPx: 800, heightPx: 1000 });
const oneBytes = Buffer.from(one.output('arraybuffer') as ArrayBuffer);
writeFileSync('/tmp/sandogh-pdf-test-1.pdf', oneBytes);
pdfChecks('تصویر کوتاه', oneBytes, 1);

// ۲) تصویر بلند (جدول چند صفحه‌ای) → چند صفحه
const tall = buildPdfFromImage({ dataUrl: TINY_JPEG, widthPx: 800, heightPx: 6000 });
const tallBytes = Buffer.from(tall.output('arraybuffer') as ArrayBuffer);
writeFileSync('/tmp/sandogh-pdf-test-2.pdf', tallBytes);
// ارتفاع تصویر در mm = 6000*A4width/800 ≈ 1587mm؛ A4 ≈ 297mm → 6 صفحه
pdfChecks('تصویر بلند', tallBytes, 6);

// ۳) استایل عکس‌برداری: بازنشانی position/left (وگرنه PDF خالی/سفید می‌شود)
const capStyle = captureStyleFor(1274);
check('captureStyle: position=static', capStyle.position === 'static');
check('captureStyle: left=auto', capStyle.left === 'auto');
check('captureStyle: top=auto', capStyle.top === 'auto');
check('captureStyle: marginTop منفی برش صفحه', capStyle.marginTop === '-1274px');

console.log('━━━━━━━━━━━━━━━━━━━━');
if (failures === 0) {
  console.log('🎉 آزمون PDF سبز است.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق.`);
  process.exitCode = 1;
}

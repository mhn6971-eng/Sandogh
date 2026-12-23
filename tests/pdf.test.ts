/**
 * آزمون ساختار PDF (بدون مرورگر) — اجرا: npx tsx tests/pdf.test.ts
 * نتیجه در /tmp/sandogh-pdf-test*.pdf نوشته می‌شود تا با pypdf هم باز شدنش بررسی شود.
 */

/// <reference types="node" />

import { writeFileSync } from 'node:fs';

import { buildPdfFromImage, captureStyleFor, desaturateInPlace, headerForPage, inkSampleCount, planSlices, safeCutPoints } from '../src/shared/utils/pdf-core';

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

// ۴) تشخیص عکس سفید + سیاه‌وسفیدسازی پیکسلی
{
  const white = new Uint8ClampedArray(64).fill(255);
  check('inkSampleCount: عکس تماماً سفید = صفر', inkSampleCount(white, 4) === 0);

  const withInk = new Uint8ClampedArray(64).fill(255);
  withInk[4 * 8] = 20; // یک پیکسل تیره (روی شبکهٔ نمونه‌برداری)
  check('inkSampleCount: عکس با جوهر ≥ ۱', inkSampleCount(withInk, 4) >= 1);

  const lightGray = new Uint8ClampedArray(64).fill(250);
  check('inkSampleCount: خاکستری ۲۵۰ (حاشیهٔ روشن) جوهر حساب نمی‌شود', inkSampleCount(lightGray, 4) === 0);

  const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
  desaturateInPlace(px);
  const g1 = Math.round(0.299 * 255);
  check('desaturate: قرمز → خاکستری', Math.round(px[0]) === g1 && px[1] === px[0] && px[2] === px[0]);
  check('desaturate: آلفا دست‌نخورده', px[3] === 255);
}
console.log('تشخیص عکس سفید و سیاه‌وسفیدسازی: ✓');

{
  const cuts = safeCutPoints([50, 90, 100, 150], [{ top: 60, bottom: 100 }, { top: 104, bottom: 150 }]);
  check('برش از وسط ردیف نمی‌گذرد', JSON.stringify(cuts) === '[50,100,150]');
}

{
  const two = [{ top: 100, bottom: 140 }, { top: 640, bottom: 680 }];
  const rows = Array.from({ length: 20 }, (_, i) => (i + 1) * 40);
  const over = planSlices(800, 738, rows);
  check('ردیف آخر از کاغذ بیرون نمی‌زند و به صفحهٔ بعد می‌رود', over.length === 2 && over.every((s) => s.height <= 746) && over[0].height === 720);
  check('سرستون جدول ادامه‌دار تکرار می‌شود', headerForPage(two, 400)?.top === 100);
  check('شروع جدول تازه: سرستون جدول قبلی تکرار نمی‌شود', headerForPage(two, 610) === null);
}

// ---------- planSlices: تکرار سرستون (هدر جدول) در هر صفحهٔ چندصفحه‌ای ----------
{
  const H = 1274;
  const headers = [{ top: 100, bottom: 140 }]; // هدر ۴۰px نزدیک بالای برگه

  // بدون هدر: رفتار قبلی دست‌نخورده
  const noHead = planSlices(H * 2, H, []);
  check('planSlices بدون هدر: دو صفحهٔ کامل', noHead.length === 2 && noHead[0].height === H && noHead[1].height === H);

  // صفحهٔ اول از صفر شروع می‌شود → هدر داخل خودِ محتوا است و جای اضافه نمی‌گیرد
  const withHead = planSlices(H * 3, H, [], headers);
  check('planSlices با هدر: صفحهٔ اول ارتفاع کامل', withHead[0].height === H);

  // صفحه‌های ادامه ۴۰px کمتر محتوا می‌گیرند تا جای سرستونِ تکراری خالی بماند
  const afterFirst = withHead.slice(1);
  check(
    'planSlices با هدر: صفحه‌های ادامه جای هدر را خالی می‌گذارند',
    afterFirst.length > 0 && afterFirst.every((s) => s.height <= H - 40 + 0.5),
  );

  // جمع ارتفاع همهٔ برش‌ها = ارتفاع کل محتوا (هیچ ردیفی جا نمی‌ماند)
  check('planSlices با هدر: جمع ارتفاع‌ها = کل محتوا', withHead.reduce((a, s) => a + s.height, 0) === H * 3);

  // محتوای کوتاه‌تر از یک صفحه دست‌نخورده می‌ماند (هدر هنوز وارد محتوا نشده)
  const mid = planSlices(600, H, [], headers);
  check('planSlices با هدر: محتوای کوتاه‌تر از صفحه دست‌نخورده', mid.length === 1 && mid[0].height === 600);
}

console.log('━━━━━━━━━━━━━━━━━━━━');
if (failures === 0) {
  console.log('🎉 آزمون PDF سبز است.');
} else {
  console.log(`❌ ${failures} آزمون ناموفق.`);
  process.exitCode = 1;
}

// ---------- planSlices: برش دقیقاً بین ردیف‌ها ----------

const gaps0 = planSlices(1274, 1274, []);
console.assert(gaps0.length === 1 && gaps0[0].height === 1274, 'page: single slice exact');

const t1 = planSlices(1274 * 2, 1274, [600, 1270, 1900]);
// صفحهٔ اول باید نزدیک 1274 برش بخورد و چون شکاف 1270 هست، همان‌جا می‌شکند (نه وسط متن)
console.assert(t1[0].height === 1270 && t1[1].height === 1278, 'page: cuts at gap near page end');

const t2 = planSlices(1000, 300, [250, 480, 730, 950]);
console.assert(t2.every((s) => [250, 300, 480, 730, 950, 1000].includes(s.offset + s.height) || s.offset + s.height === 1000), 'page: all cuts at gaps');
console.assert(t2.reduce((a, s) => a + s.height, 0) === 1000, 'page: heights sum to total');
console.assert(t2.slice(0, -1).every((s) => s.height >= 120), 'page: min slice size');

const t3 = planSlices(500, 1274, []);
console.assert(t3.length === 1 && t3[0].height === 500, 'page: shorter than one page');

const t4 = planSlices(2548, 1274, [5000, -3, 0, 2548]);
console.assert(t4.length === 2 && t4[0].height === 1274, 'page: invalid cut points ignored');

console.log('planSlices: ✓');

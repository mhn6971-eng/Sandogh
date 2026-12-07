/** آزمون قفل ماه + خروجی اکسل */
import assert from 'node:assert';

import { isMonthLocked, monthLockKey } from '../src/shared/domain/lock';
import { buildExcelHtml, type ExcelSheet } from '../src/shared/utils/excel';

// قفل ماه
{
  assert.strictEqual(monthLockKey(1405, 9), '1405-09');
  assert.strictEqual(monthLockKey(1405, 12), '1405-12');
  assert.ok(isMonthLocked(['1405-09'], 1405, 9), 'ماه قفل باید قفل باشد');
  assert.ok(!isMonthLocked(['1405-09'], 1405, 10), 'ماه دیگر قفل نیست');
  assert.ok(!isMonthLocked(undefined, 1405, 9), 'بدون فهرست = بدون قفل');
}
console.log('قفل ماه: ✓');

// اکسل: ساختار + رهایی از HTML
{
  const sheets: ExcelSheet[] = [
    {
      title: 'گزارش <تست>',
      headers: ['نام', 'مبلغ (ریال)'],
      rows: [
        ['رضا', '40000000'],
        ['a & b', '<script>'],
      ],
    },
  ];
  const html = buildExcelHtml(sheets);
  assert.ok(html.includes('dir="rtl"'), 'راست‌به‌چپ باشد');
  assert.ok(html.includes('application') === false, 'فقط محتوای HTML');
  assert.ok(html.includes('40000000'), 'اعداد بدون جداکننده تا اکسل عدد بفهمد');
  assert.ok(!html.includes('<script>'), 'تگ‌ها باید رهایی شوند');
  assert.ok(html.includes('&lt;script&gt;'), 'رهایی HTML درست است');
  assert.ok(html.includes('گزارش &lt;تست&gt;'), 'عنوان هم رهایی می‌شود');
}
console.log('خروجی اکسل: ✓');

console.log('🎉 آزمون قفل ماه و اکسل سبز است.');

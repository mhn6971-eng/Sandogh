/**
 * آزمون قالب‌بندی ریال/تومان.
 * اجرا: npx tsx tests/format.test.ts
 */

import assert from 'node:assert/strict';

import { formatRial, formatTomanHuman, parseAmount, parseSignedAmount } from '../src/shared/utils/format';

// تومان خوانا — دقیقاً مطابق خواسته: «۴ میلیون تومان» زیر «۴۰٬۰۰۰٬۰۰۰ ریال»
assert.equal(formatTomanHuman(40_000_000), '۴ میلیون تومان');
assert.equal(formatTomanHuman(383_250_000), '۳۸ میلیون و ۳۲۵ هزار تومان');
assert.equal(formatTomanHuman(2_768_000_000), '۲۷۶ میلیون و ۸۰۰ هزار تومان');
assert.equal(formatTomanHuman(20_130_000_000), '۲ میلیارد و ۱۳ میلیون تومان');
assert.equal(formatTomanHuman(42_852_839_000), '۴ میلیارد و ۲۸۵ میلیون و ۲۸۳ هزار و ۹۰۰ تومان');
assert.equal(formatTomanHuman(500), '۵۰ تومان');
assert.equal(formatTomanHuman(5), '۱ تومان'); // رُند نزدیک‌ترین
assert.equal(formatTomanHuman(0), '۰ تومان');
assert.equal(formatTomanHuman(-40_000_000), '−۴ میلیون تومان');
console.log('✓ تومان خوانا');

// ریال: دو خط — ریال و زیرش تومان
const two = formatRial(40_000_000);
assert.ok(two.startsWith('۴۰,۰۰۰,۰۰۰ ریال'), 'خط اول ریال');
assert.ok(two.includes('\n۴ میلیون تومان'), 'خط دوم تومان');
console.log('✓ ریال + تومان (دو خط)');

// ماندهٔ بانک می‌تواند منفی یا صفر باشد؛ بقیهٔ مبلغ‌ها نه
for (const t of ['-2120610000', '−۲,۱۲۰,۶۱۰,۰۰۰', '۲٬۱۲۰٬۶۱۰٬۰۰۰−', '–2120610000']) assert.equal(parseSignedAmount(t), -2_120_610_000, t);
assert.equal(parseSignedAmount('3,839,390,000'), 3_839_390_000);
assert.equal(parseSignedAmount('-0'), 0);
for (const t of ['', '-', 'abc', '12a']) assert.equal(parseSignedAmount(t), null, t);
assert.equal(parseAmount('-5'), null);
console.log('✓ مبلغ منفی');

console.log('format.test: همهٔ آزمون‌ها سبز شد ✓');

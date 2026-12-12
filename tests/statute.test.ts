/** آزمون متن اساسنامه و ذخیرهٔ «قبول دارم» (statute) */
import assert from 'node:assert';

import {
  STATUTE_ARTICLES,
  STATUTE_COMMITMENT,
  STATUTE_SUBTITLE,
  STATUTE_TITLE,
  approveStatute,
  isStatuteApproved,
} from '../src/sections/statute/statute-data';

// ۱) ساختار متن: ۱۹ مادهٔ پشت‌سرهم با عنوان و بدنهٔ کامل
assert.equal(STATUTE_ARTICLES.length, 19, 'اساسنامه باید ۱۹ ماده داشته باشد');
STATUTE_ARTICLES.forEach((a, i) => {
  assert.equal(a.n, i + 1, `شمارهٔ مادهٔ ${i + 1} پشت‌سرهم می‌آید`);
  assert.ok(a.title.trim().length > 0, `مادهٔ ${a.n} عنوان دارد`);
  assert.ok(a.body.length > 0, `مادهٔ ${a.n} بدنه دارد`);
  for (const p of a.body) assert.ok(p.trim().length > 0, `مادهٔ ${a.n} پاراگراف خالی ندارد`);
});
assert.equal(STATUTE_TITLE, 'اساسنامه و آیین‌نامه‌های صندوق');
assert.ok(STATUTE_SUBTITLE.includes('شب‌زنده‌داران'), 'زیرعنوان نام صندوق را دارد');
assert.ok(STATUTE_COMMITMENT.includes('پذیرفته و متعهد'), 'جملهٔ تعهد عضو کامل است');
console.log('ساختار ۱۹ ماده + عنوان + جملهٔ تعهد: ✓');

// ۲) ذخیرهٔ تأیید — مثل راهنما، برای هر حساب جداگانه
const store = new Map<string, string>();
(globalThis as { window?: unknown }).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  },
};

assert.equal(isStatuteApproved('modir1'), false, 'قبل از تأیید: هنوز قبول نکرده');
approveStatute('modir1');
assert.equal(isStatuteApproved('modir1'), true, 'بعد از «قبول دارم»: تأیید ثبت می‌شود');
assert.equal(isStatuteApproved('N001'), false, 'تأیید یک حساب به حساب دیگر سرایت نمی‌کند');
assert.equal(isStatuteApproved('modir1'), true, 'تأیید حساب دیگر، تأیید قبلی را پاک نمی‌کند');
console.log('ذخیرهٔ «قبول دارم» به‌تنهایی برای هر حساب: ✓');

console.log('همهٔ آزمون‌های اساسنامه سبز شد.');

/** آزمون متن اساسنامه و ذخیرهٔ «قبول دارم» (statute) */
import assert from 'node:assert';

import {
  STATUTE_ARTICLES,
  STATUTE_COMMITMENT,
  STATUTE_SUBTITLE,
  STATUTE_TITLE,
  approveStatute,
  getStatuteArticles,
  isStatuteApproved,
  statuteFromDraft,
  statuteToDraft,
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

// ۳) متن اساسنامه: ویرایش حسابدار اولویت دارد، وگرنه متن پیش‌فرض برنامه
assert.equal(getStatuteArticles(undefined), STATUTE_ARTICLES, 'بدون ویرایش → متن پیش‌فرض');
assert.equal(getStatuteArticles({}), STATUTE_ARTICLES, 'بدون کلید → متن پیش‌فرض');
assert.equal(getStatuteArticles({ statuteArticles: [] }), STATUTE_ARTICLES, 'آرایهٔ خالی → متن پیش‌فرض');
const custom = [{ n: 1, title: 'مادهٔ تست', body: ['بند اول', 'بند دوم'] }];
assert.equal(getStatuteArticles({ statuteArticles: custom }), custom, 'ویرایش حسابدار اعمال می‌شود');
console.log('اولویت متن ویرایش‌شدهٔ حسابدار: ✓');

// ۴) چرخهٔ ویرایش: پیش‌نویس → ذخیره باید همان متن را بسازد (عنوان‌ها و پاراگراف‌ها دست‌نخورده)
const draft = statuteToDraft(STATUTE_ARTICLES);
const back = statuteFromDraft(draft);
assert.deepEqual(back, STATUTE_ARTICLES, 'چرخهٔ ویرایش، متن اصلی را عوض نمی‌کند');
const fromBlank = statuteFromDraft([
  { title: '  ', bodyText: '\n\n' },
  { title: ' دو ', bodyText: 'x\n\ny' },
]);
assert.equal(fromBlank.length, 1, 'مادهٔ کاملاً خالی حذف می‌شود');
assert.equal(fromBlank[0].n, 1, 'شمارهٔ ماده از روی ترتیب دوباره می‌شود');
assert.deepEqual(fromBlank[0].body, ['x', 'y'], 'خط‌های خالی داخل ماده حذف می‌شوند');
console.log('چرخهٔ پیش‌نویس ویرایش: ✓');

console.log('همهٔ آزمون‌های اساسنامه سبز شد.');

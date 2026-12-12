/** آزمون محافظت رمز محلی هنگام «دریافت اول از سرور» (sync-accounts) */
import assert from 'node:assert';

import { preserveEditedPasswords } from '../src/shared/domain/sync-accounts';
import { seedData } from '../src/shared/domain/seed';
import { hashPassword } from '../src/shared/utils/password';

const local = seedData();
const remote = seedData();
const target = remote.accounts[0].username;

// سرور: رمز قدیمی + «عوض رمز» الزامی؛ دستگاه: رمز جدید عوض شده ولی هنوز ارسال نشده
remote.accounts = remote.accounts.map((a) =>
  a.username === target ? { ...a, passwordHash: hashPassword('1234'), mustChangePassword: true } : a,
);
local.accounts = local.accounts.map((a) =>
  a.username === target ? { ...a, passwordHash: hashPassword('9876'), mustChangePassword: false } : a,
);

// ۱) رمز عوض‌شدهٔ محلی در دریافت اول حفظ می‌شود
const [merged, kept] = preserveEditedPasswords(remote, local, new Set([target]));
assert.equal(kept, true, 'چیزی باید حفظ شود');
const m = merged.accounts.find((a) => a.username === target);
assert.ok(m, 'حساب هدف در خروجی هست');
assert.equal(m.passwordHash, hashPassword('9876'), 'رمز جدید محلی بازنویسی نمی‌شود');
assert.equal(m.mustChangePassword, false, 'پرچم «عوض رمز» محلی بازنویسی نمی‌شود');

// ۲) حساب‌های ویرایش‌نشده دست نمی‌خورند
const untouched = remote.accounts.filter((a) => a.username !== target);
for (const a of untouched) {
  const b = merged.accounts.find((x) => x.username === a.username);
  assert.equal(b, a, `حساب ${a.username} دست‌نخورده می‌ماند`);
}

// ۳) بدون ویرایش محلی — همان دادهٔ سرور برمی‌گردد (dirty نمی‌شود)
const [plain, keptPlain] = preserveEditedPasswords(remote, local, new Set());
assert.equal(keptPlain, false, 'بدون ویرایش چیزی حفظ نمی‌شود');
assert.equal(plain, remote, 'دادهٔ سرور دست‌نخورده برمی‌گردد');

// ۴) ویرایشِ هم‌ارز با سرور — نیازی به حفظ/.dirty نیست
const sameLocal = { ...remote };
const [equal, keptEqual] = preserveEditedPasswords(remote, sameLocal, new Set([target]));
assert.equal(keptEqual, false, 'اگر رمز محلی با سرور یکی باشد، چیزی حفظ نمی‌شود');
assert.equal(equal, remote, 'دادهٔ سرور دست‌نخورده برمی‌گردد');

console.log('محافظت رمز محلی در دریافت اول سرور: ✓');

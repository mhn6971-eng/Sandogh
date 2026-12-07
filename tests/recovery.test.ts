/** آزمون بازیابی رمز عبور: کد، هش، انقضا، درخواست ایمیل و mailto */
import assert from 'node:assert';

import {
  buildEmailRequest,
  buildMailto,
  clearRecoveryCode,
  hashCode,
  makeRecoveryCode,
  recoveryEmailBody,
  RECOVERY_TTL_MS,
  saveRecoveryCode,
  verifyRecoveryCode,
} from '../src/shared/domain/recovery';

// شبیه‌سازی localStorage برای اجرای نود
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
  configurable: true,
});

// کد ۶ رقمی
{
  const code = makeRecoveryCode();
  assert.match(code, /^\d{6}$/, 'کد باید ۶ رقم باشد');
}
console.log('کد بازیابی: ✓');

// ذخیره + تأیید + انقضا
{
  const now = Date.now();
  saveRecoveryCode('N008', '123456', 'a@b.com', now);
  assert.ok(verifyRecoveryCode('N008', '123456', now + 1000), 'کد درست باید تأیید شود');
  assert.ok(!verifyRecoveryCode('N008', '654321', now + 1000), 'کد غلط نباید تأیید شود');
  assert.ok(
    !verifyRecoveryCode('N008', '123456', now + RECOVERY_TTL_MS + 1),
    'کد پس از انقضا نباید تأیید شود',
  );
  clearRecoveryCode('N008');
  assert.ok(!verifyRecoveryCode('N008', '123456', now), 'پس از پاک‌سازی نباید تأیید شود');
}
console.log('ذخیره/تأیید/انقضای کد: ✓');

// هش: کد خام ذخیره نمی‌شود
{
  saveRecoveryCode('N001', '424242', 'x@y.z');
  const raw = store.get('sandogh-shab:recovery:v1:n001') ?? '';
  assert.ok(!raw.includes('424242'), 'کد خام نباید در ذخیره‌سازی باشد');
  assert.ok(raw.includes(hashCode('424242')), 'هش کد باید ذخیره شود');
}
console.log('هش‌شدن کد: ✓');

// درخواست ایمیل (FormSubmit) + متن و mailto
{
  const request = buildEmailRequest('User@Example.com', 'صندوق شب‌زنده‌داران', 'N001', '111222');
  assert.ok(request.url.includes('formsubmit.co/ajax/User@Example.com'), 'آدرس سرویس ایمیل درست نیست');
  assert.ok(request.body.message.includes('111222'), 'کد باید در متن ایمیل باشد');
  assert.ok(request.body.message.includes('N001'), 'نام کاربری باید در متن باشد');
  assert.ok(recoveryEmailBody('صندوق', 'N001', '111222').includes('با تشکر، مدیر صندوق قرض‌الحسنه شب‌زنده‌داران'), 'امضا باید باشد');
  const mailto = buildMailto('user@example.com', 'صندوق', 'N001', '111222');
  assert.ok(mailto.startsWith('mailto:user@example.com'), 'mailto باید به ایمیل کاربر باشد');
  assert.ok(mailto.includes('subject='), 'موضوع باید باشد');
}
console.log('درخواست ایمیل و mailto: ✓');

console.log('🎉 آزمون بازیابی رمز سبز است.');

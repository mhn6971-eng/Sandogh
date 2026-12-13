/**
 * آزمون نشست: ۲ ساعت بی‌فعالیتی (بدون «مرا به خاطر بسپار») + ۵ دقیقه خروج از برنامه.
 * اجرا: npx tsx tests/session.test.ts
 */

import assert from 'node:assert/strict';

import { BG_LOCK_MS, SESSION_IDLE_MS, isBackgroundLocked, isSessionExpired } from '../src/shared/utils/session';

assert.equal(SESSION_IDLE_MS, 2 * 60 * 60 * 1000);

const t0 = 1_000_000;
assert.equal(isSessionExpired(t0, t0 + 60 * 60 * 1000), false); // ۱ ساعت بی‌فعالیتی → هنوز وارد
assert.equal(isSessionExpired(t0, t0 + 2 * 60 * 60 * 1000 - 1), false); // یک ثانیه مانده
assert.equal(isSessionExpired(t0, t0 + 2 * 60 * 60 * 1000), true); // دقیقاً ۲ ساعت → خروج
assert.equal(isSessionExpired(t0, t0 + 5 * 60 * 60 * 1000), true); // بیشتر → خروج
assert.equal(isSessionExpired(t0, t0 + 30 * 60 * 1000, 30 * 60 * 1000), true); // حد سفارشی

// قفل پس‌زمینه: ۵ دقیقه بعد از خروج از برنامه
assert.equal(BG_LOCK_MS, 5 * 60 * 1000);
assert.equal(isBackgroundLocked(t0, t0 + 60_000), false); // ۱ دقیقه → باز
assert.equal(isBackgroundLocked(t0, t0 + 5 * 60 * 1000 - 1), false); // یک ثانیه مانده
assert.equal(isBackgroundLocked(t0, t0 + 5 * 60 * 1000), true); // دقیقاً ۵ دقیقه → قفل
assert.equal(isBackgroundLocked(t0, t0 + 40 * 60 * 1000), true); // بیشتر → قفل
assert.equal(isBackgroundLocked(t0, t0 + 10_000, 10_000), true); // حد سفارشی

console.log('session.test: همهٔ آزمون‌ها سبز شد ✓');

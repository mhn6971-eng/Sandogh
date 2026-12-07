/**
 * آزمون خروج خودکار نشست (۲ ساعت بی‌فعالیتی).
 * اجرا: npx tsx tests/session.test.ts
 */

import assert from 'node:assert/strict';

import { IDLE_TIMEOUT_MS, isSessionIdle } from '../src/shared/utils/session';

assert.equal(IDLE_TIMEOUT_MS, 2 * 60 * 60 * 1000);

const t0 = 1_000_000;
assert.equal(isSessionIdle(t0, t0 + 60 * 60 * 1000), false); // ۱ ساعت → فعال
assert.equal(isSessionIdle(t0, t0 + 2 * 60 * 60 * 1000 - 1), false); // یک ثانیه مانده
assert.equal(isSessionIdle(t0, t0 + 2 * 60 * 60 * 1000), true); // دقیقاً ۲ ساعت → خروج
assert.equal(isSessionIdle(t0, t0 + 5 * 60 * 60 * 1000), true); // بیشتر → خروج
assert.equal(isSessionIdle(t0, t0 + 30 * 60 * 1000, 30 * 60 * 1000), true); // حد سفارشی

console.log('session.test: همهٔ آزمون‌ها سبز شد ✓');

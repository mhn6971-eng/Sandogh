/**
 * آزمون همگام‌سازی ابری: planSync (منطق خالص).
 * اجرا: npx tsx tests/cloud.test.ts
 */

import assert from 'node:assert/strict';

import { planSync, type CloudSnapshot } from '../src/shared/utils/cloud';

// ————— planSync —————
{
  const s = (revision: number, data: unknown = null): CloudSnapshot => ({ revision, data });

  assert.deepEqual(planSync(s(5), 5, false), { action: 'up-to-date' }, 'هم‌نسخه بدون تغییر = به‌روز');
  assert.deepEqual(planSync(s(5), 5, true), { action: 'push', baseRevision: 5 }, 'هم‌نسخه با تغییر = push');
  assert.deepEqual(planSync(s(7), 5, false), { action: 'pull', server: s(7) }, 'سرور جدیدتر بدون تغییر محلی = pull');
  assert.equal(planSync(s(7), 5, true).action, 'force-push', 'هر دو تغییر کرده = force-push با پشتیبان');
  assert.equal((planSync(s(7), 5, true) as { baseRevision: number }).baseRevision, 7, 'مبنای force-push = نسخهٔ سرور');
  assert.deepEqual(planSync(s(3), 5, true), { action: 'push', baseRevision: 3 }, 'سرور قدیمی‌تر = push با مبنای سرور');
  assert.deepEqual(planSync(s(0), 0, true), { action: 'push', baseRevision: 0 }, 'اولین همگام‌سازی = push با base صفر');
}

console.log('━━━━━━━━━━━━━━━━━━━━');
console.log('🎉 آزمون منطق همگام‌سازی ابری سبز است.');

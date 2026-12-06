/**
 * آزمون همگام‌سازی ابری: planSync (منطق خالص) + cloudGet/cloudPost (fetch شبیه‌سازی‌شده).
 * اجرا: npx tsx tests/cloud.test.ts
 */

import assert from 'node:assert/strict';

import { cloudGet, cloudPost, planSync, type CloudSnapshot } from '../src/shared/utils/cloud';

const cfg = { url: 'https://example.supabase.co', token: 'tok' };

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

// ————— cloudGet / cloudPost با fetch شبیه‌سازی‌شده —————
void (async () => {
  const calls: { url: string; method: string; body?: string; headers: Record<string, string> }[] = [];
  const realFetch = globalThis.fetch;
  let response: { status: number; body: unknown } = { status: 200, body: { ok: true, revision: 2, data: { a: 1 } } };
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined, headers: (init?.headers ?? {}) as Record<string, string> });
    return Promise.resolve({ ok: response.status < 400, status: response.status, json: () => Promise.resolve(response.body) });
  }) as typeof fetch;

  // GET موفق
  const got = await cloudGet(cfg);
  assert.equal(got.ok, true);
  if (got.ok) {
    assert.equal(got.snapshot.revision, 2);
    assert.deepEqual(got.snapshot.data, { a: 1 });
  }
  assert.equal(calls[0].url, 'https://example.supabase.co/functions/v1/sync', 'آدرس تابع درست');
  assert.equal(calls[0].headers['x-sync-token'], 'tok', 'توکن در هدر می‌رود');

  // POST موفق
  response = { status: 200, body: { ok: true, revision: 3 } };
  const posted = await cloudPost(cfg, { b: 2 }, 2);
  assert.deepEqual(posted, { ok: true, revision: 3 });
  const postCall = calls.find((c) => c.method === 'POST')!;
  assert.deepEqual(JSON.parse(postCall.body!), { data: { b: 2 }, baseRevision: 2 }, 'بدنهٔ POST درست');

  // برخورد نسخه (409)
  response = { status: 409, body: { ok: false, error: 'conflict' } };
  const conflicted = await cloudPost(cfg, { b: 3 }, 2);
  assert.deepEqual(conflicted, { ok: false, error: 'conflict' });

  // خطای شبکه
  globalThis.fetch = (() => Promise.reject(new Error('offline'))) as typeof fetch;
  assert.deepEqual(await cloudGet(cfg), { ok: false, error: 'network' });
  assert.deepEqual(await cloudPost(cfg, {}, 0), { ok: false, error: 'network' });

  // آدرس با اسلش انتهایی → بدون اسلش دوباره
  globalThis.fetch = realFetch;

  console.log('━━━━━━━━━━━━━━━━━━━━');
  console.log('🎉 آزمون همگام‌سازی ابری سبز است.');
})();

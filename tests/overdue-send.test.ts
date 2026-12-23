import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';

import { buildDailyReportChunks } from '../src/shared/domain/daily-report';
import { seedData } from '../src/shared/domain/seed';
import { sendOverdueReport } from '../src/shared/utils/overdue-send';

const TODAY = '2026-12-23';
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('پیام معوقات فقط به کانال معوقات می‌رود و متنش همان پیام خودکار است', async () => {
  const sent: { chat_id: string; text: string }[] = [];
  globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  }) as typeof fetch;
  const data = seedData();
  const result = await sendOverdueReport(data, { token: 't', channelId: '@overdue' }, TODAY);
  assert.equal(result.ok, true);
  assert.deepEqual([...new Set(sent.map((m) => m.chat_id))], ['@overdue']);
  assert.deepEqual(sent.map((m) => m.text), buildDailyReportChunks(data, TODAY));
});

test('پیام معوقات: خطای قطعی همان لحظه برمی‌گردد', async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ ok: false, description: 'chat not found' }), { status: 400 });
  }) as typeof fetch;
  const result = await sendOverdueReport(seedData(), { token: 't', channelId: '@x' }, TODAY);
  assert.equal(result.ok, false);
  assert.equal(calls, 1);
});

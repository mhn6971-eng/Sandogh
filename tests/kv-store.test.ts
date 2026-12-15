import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';

import { kvGet, kvSet } from '../src/shared/domain/kv-store';

test('kv: نوشتن و خواندن در IndexedDB', async () => {
  await kvSet('k1', 'سلام');
  assert.equal(await kvGet('k1'), 'سلام');
  assert.equal(await kvGet('missing'), null);
});

test('kv: مقدار بزرگ (چند مگابایت) ذخیره می‌شود', async () => {
  const big = 'ا'.repeat(3_000_000);
  await kvSet('big', big);
  assert.equal((await kvGet('big'))?.length, big.length);
});

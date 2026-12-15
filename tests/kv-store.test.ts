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

import { createDeviceKey, decryptWithDeviceKey, encryptWithDeviceKey } from '../src/shared/utils/local-vault';
import { loadDeviceKey, saveDeviceKey } from '../src/shared/domain/kv-store';

test('کلید دستگاه در IndexedDB ذخیره و دوباره خوانده می‌شود، و پشتیبان خودکار رمزگشایی می‌شود', async () => {
  const key = await createDeviceKey();
  await saveDeviceKey(key);
  const loaded = (await loadDeviceKey()) as CryptoKey;
  assert.ok(loaded);
  const text = await encryptWithDeviceKey('{"members":[]}', loaded);
  assert.ok(!text.includes('members'));
  assert.equal(await decryptWithDeviceKey(text, loaded), '{"members":[]}');
  const other = await createDeviceKey();
  assert.equal(await decryptWithDeviceKey(text, other), null);
});

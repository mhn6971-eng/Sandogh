import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decryptVault, encryptVault } from '../src/shared/utils/local-vault';

test('پشتیبان رمزدار: رمز درست برمی‌گرداند و رمز غلط null', async () => {
  const text = JSON.stringify({ members: [{ fullName: 'علی' }], amount: 1500000 });
  const file = await encryptVault(text, '123456');
  assert.ok(!file.includes('علی'), 'متن ساده نباید در فایل باشد');
  assert.equal(await decryptVault(file, '123456'), text);
  assert.equal(await decryptVault(file, '654321'), null);
});

test('پشتیبان رمزدار: هر بار نمک و IV تازه، و فایل خراب null', async () => {
  const a = await encryptVault('x', 'pw');
  const b = await encryptVault('x', 'pw');
  assert.notEqual(a, b);
  assert.equal(await decryptVault('{bad json', 'pw'), null);
  assert.equal(await decryptVault('{"format":"other"}', 'pw'), null);
});

test('رمز خالی رد می‌شود', async () => {
  await assert.rejects(encryptVault('x', ''));
});

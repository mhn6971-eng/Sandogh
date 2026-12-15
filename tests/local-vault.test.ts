import { test } from 'node:test';
import assert from 'node:assert/strict';

import { decryptVault, encryptVault, generateRecoveryCode } from '../src/shared/utils/local-vault';

test('پشتیبان: رمز ورود درست باز می‌کند، رمز غلط نه، متن ساده در فایل نیست', async () => {
  const text = JSON.stringify({ members: [{ fullName: 'علی' }], amount: 1500000 });
  const { file } = await encryptVault(text, '123456');
  assert.ok(!file.includes('علی'));
  assert.equal(await decryptVault(file, '123456'), text);
  assert.equal(await decryptVault(file, '654321'), null);
});

test('پشتیبان: با کد بازیابی باز می‌شود، حتی اگر رمز ورود عوض شده باشد', async () => {
  const { file, recoveryCode } = await encryptVault('داده', 'old-pass');
  assert.match(recoveryCode, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$/);
  assert.equal(await decryptVault(file, recoveryCode), 'داده');
  // کد بازیابی با فاصله/کوچک‌وبزرگ هم پذیرفته شود
  assert.equal(await decryptVault(file, recoveryCode.toLowerCase().replace(/-/g, ' ')), 'داده');
  assert.equal(await decryptVault(file, generateRecoveryCode()), null);
});

test('پشتیبان: هر بار نمک و کلید تازه، فایل خراب null، رمز خالی رد', async () => {
  const a = await encryptVault('x', 'pw');
  const b = await encryptVault('x', 'pw');
  assert.notEqual(a.file, b.file);
  assert.equal(await decryptVault('{bad json', 'pw'), null);
  assert.equal(await decryptVault('{"format":"other"}', 'pw'), null);
  await assert.rejects(encryptVault('x', ''));
});

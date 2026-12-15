import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMultipartBody, parseDataUrl, receiptFileName, receiptFolderName } from '../src/shared/utils/drive-backup';

test('نام پوشهٔ عضو: کد و نام', () => {
  assert.equal(receiptFolderName(' N001 ', ' علی '), 'N001 علی');
  assert.equal(receiptFolderName('', ''), 'عضو');
});

test('نام فایل فیش: سال-ماه-شناسه با پسوند درست', () => {
  assert.equal(receiptFileName({ year: 1405, month: 9, id: 'p12' }, 'image/jpeg'), '1405-09-p12.jpg');
  assert.equal(receiptFileName({ year: 1405, month: 10, id: 'p3' }, 'image/png'), '1405-10-p3.png');
});

test('dataURL base64 به بایت تبدیل می‌شود', () => {
  const parsed = parseDataUrl('data:image/png;base64,AAEC');
  assert.ok(parsed);
  assert.equal(parsed!.mime, 'image/png');
  assert.deepEqual(Array.from(parsed!.bytes), [0, 1, 2]);
});

test('dataURL نامعتبر → null', () => {
  assert.equal(parseDataUrl('not-a-data-url'), null);
});

test('بدنهٔ multipart شامل متادیتا و بایت‌های فایل است', () => {
  const body = buildMultipartBody({ name: 'x.jpg', parents: ['f1'] }, 'image/jpeg', new Uint8Array([9, 8, 7]), 'b');
  const text = new TextDecoder().decode(body);
  assert.ok(text.includes('"name":"x.jpg"'));
  assert.ok(text.includes('Content-Type: image/jpeg'));
  assert.ok(text.endsWith('--b--'));
  assert.ok(Array.from(body).join(',').includes('9,8,7'));
});

/**
 * آزمون اثرانگشت پشتیبان درایو: فقط وقتی داده عوض شده فایل ارسال شود.
 * اجرا: npx tsx tests/drive-fingerprint.test.ts
 */

import assert from 'node:assert/strict';

import { contentFingerprint } from '../src/shared/utils/drive-backup';

const a = JSON.stringify({ kind: 'sandogh-backup', data: { x: 1 } }, null, 2);
const b = JSON.stringify({ kind: 'sandogh-backup', data: { x: 1 } }, null, 2);
const c = JSON.stringify({ kind: 'sandogh-backup', data: { x: 2 } }, null, 2);

assert.equal(contentFingerprint(a), contentFingerprint(b)); // داده یکسان → بدون ارسال
assert.notEqual(contentFingerprint(a), contentFingerprint(c)); // داده تغییر کرده → ارسال
assert.equal(typeof contentFingerprint(''), 'string');

console.log('drive-fingerprint.test: همهٔ آزمون‌ها سبز شد ✓');

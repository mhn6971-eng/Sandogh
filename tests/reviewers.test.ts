/** آزمون مسئولان بررسی واریزها + کمکی‌های پشتیبان گوگل‌درایو */
import assert from 'node:assert';

import { firstAccountOfRole, isPaymentReviewer, resolveReviewTargets } from '../src/shared/domain/reviewers';
import { SETTINGS } from '../src/shared/domain/seed';
import type { AppAccount, AppData } from '../src/shared/domain/types';
import { buildBackupContent, buildFindQuery, datedBackupName, BACKUP_FILE_NAME } from '../src/shared/utils/drive-backup';

function account(username: string, role: AppAccount['role']): AppAccount {
  return { username, role, passwordHash: 'x', mustChangePassword: false, email: `${username}@x.com`, memberId: null };
}

function makeData(accounts: AppAccount[], reviewers: { manager: string; accountant: string }): AppData {
  return {
    version: 1,
    settings: { ...SETTINGS, paymentReviewers: reviewers },
    members: [],
    payments: [],
    loans: [],
    expenses: [],
    installmentReceipts: [],
    loanChecks: [],
    notifications: [],
    accounts,
    messages: [],
    loanRequests: [],
    balanceReviews: [],
  };
}

const accounts = [
  account('modir2', 'manager'),
  account('modir1', 'manager'),
  account('Admin', 'accountant'),
  account('N001', 'member'),
];

// بدون انتخاب: نفر اول هر نقش (الفبایی)
{
  assert.strictEqual(firstAccountOfRole(accounts, 'manager'), 'modir1');
  assert.strictEqual(firstAccountOfRole(accounts, 'accountant'), 'Admin');
  const targets = resolveReviewTargets(makeData(accounts, { manager: '', accountant: '' }));
  assert.deepStrictEqual(targets, { manager: 'modir1', accountant: 'Admin' });
  assert.ok(isPaymentReviewer('modir1', makeData(accounts, { manager: '', accountant: '' })), 'مدیر اول مسئول است');
  assert.ok(isPaymentReviewer('Admin', makeData(accounts, { manager: '', accountant: '' })), 'حسابدار اول مسئول است');
  assert.ok(!isPaymentReviewer('modir2', makeData(accounts, { manager: '', accountant: '' })), 'مدیر دوم مسئول نیست');
  assert.ok(!isPaymentReviewer('N001', makeData(accounts, { manager: '', accountant: '' })), 'عضو هرگز مسئول نیست');
}
console.log('انتخاب خودکار مسئولان: ✓');

// با انتخاب صریح: همان دو نفر
{
  const data = makeData(accounts, { manager: 'modir2', accountant: 'Admin' });
  assert.strictEqual(resolveReviewTargets(data).manager, 'modir2');
  assert.ok(isPaymentReviewer('modir2', data));
  assert.ok(!isPaymentReviewer('modir1', data), 'مدیر انتخاب‌نشده مسئول نیست');
}
console.log('انتخاب صریح مسئولان: ✓');

// کمکی‌های پشتیبان درایو
{
  const q = buildFindQuery('folder123', BACKUP_FILE_NAME);
  assert.ok(q.includes("'folder123' in parents"), 'پوشه باید در جست‌وجو باشد');
  assert.ok(q.includes(`name='${BACKUP_FILE_NAME}'`), 'نام فایل باید در جست‌وجو باشد');
  const content = JSON.parse(buildBackupContent(makeData(accounts, { manager: '', accountant: '' }))) as { kind: string };
  assert.strictEqual(content.kind, 'sandogh-backup');
  assert.ok(datedBackupName(new Date('2026-12-07T10:00:00Z')).includes('2026-12-07'), 'نام تاریخ‌دار');
}
console.log('کمکی‌های پشتیبان درایو: ✓');

console.log('🎉 آزمون مسئولان بررسی سبز است.');

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildDailyReport, REPORT_MAX_CHARS } from '../src/shared/domain/daily-report';

test('گزارش: بدون عقب‌افتادگی پیام «همه به‌موقع» می‌دهد', () => {
  const data = { members: [], payments: [], loans: [], installmentReceipts: [], settings: { monthlyRatePerShare: 0 } } as never;
  const text = buildDailyReport(data, '2026-12-16');
  assert.match(text, /همه واریزها به‌موقع است/);
  assert.match(text, /قسط معوقی نیست/);
  assert.ok(text.length <= REPORT_MAX_CHARS);
});

test('گزارش: عضو با کسری واریز نام و مبلغ را نشان می‌دهد', () => {
  const data = {
    members: [{ id: 'm1', fullName: 'علی تست', code: 'A1', shares: 1, status: 'active', joinedAt: '2026-01-01', username: 'ali' }],
    payments: [],
    loans: [],
    installmentReceipts: [],
    settings: { monthlyRatePerShare: 1000, lockedMonths: [] },
  } as never;
  const text = buildDailyReport(data, '2026-12-16');
  assert.match(text, /علی تست \(A1\)/);
});

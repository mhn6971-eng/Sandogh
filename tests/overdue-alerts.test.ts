import { test } from 'node:test';
import assert from 'node:assert/strict';

import { overdueInstallmentAlerts } from '../src/shared/domain/reminders';

const loan = (over: Record<string, unknown> = {}) => ({
  id: 'وام-01', borrowerName: 'علی', borrowerType: 'member', memberUsername: 'ALI1', principal: 10_000_000,
  profit: 0, installments: 10, disbursedAt: '2026-08-01', paidInstallments: 0, notes: '', status: 'active',
  ...over,
});

test('قسط معوقِ ماه جاری اعلان می‌شود؛ قسطِ معوقِ بیش از یک ماه قبل نه', () => {
  // امروز 2026-12-16 (۱۴۰۵/۰۹/۲۵). وام ۲۰۲۶-۱۱-۰۱ (۱۴۰۵/۰۸/۱۰): قسط ۱ سررسید ۱۴۰۵/۰۹/۱۰ (معوق، ماه جاری)
  const recent = overdueInstallmentAlerts([loan({ disbursedAt: '2026-11-01' }) as never], [], '2026-12-16');
  assert.deepEqual(recent.map((a) => a.n), [1]);
  // وام ۲۰۲۶-۰۹-۰۱ (۱۴۰۵/۰۶/۱۰): قسط ۱ سررسید ۱۴۰۵/۰۷/۱۰ (دو ماه قبل) → اعلان نمی‌شود
  const old = overdueInstallmentAlerts([loan({ disbursedAt: '2026-09-01' }) as never], [], '2026-12-16');
  assert.ok(!old.some((a) => a.n === 1));
});

test('وام‌های غیرعضو و لغوشده اعلان ندارند', () => {
  const alerts = overdueInstallmentAlerts([loan({ borrowerType: 'other' }) as never, loan({ status: 'cancelled' }) as never], [], '2026-12-16');
  assert.equal(alerts.length, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildDailyReport, buildDailyReportChunks, loanInstallments, OVERDUE_SEND_DAYS, overdueSendWindow, REPORT_CHUNK_CHARS } from '../src/shared/domain/daily-report';
import { jalaliToISO } from '../src/shared/utils/jalali';

test('گزارش: بدون عقب‌افتادگی پیام «همه به‌موقع» می‌دهد', () => {
  const data = { members: [], payments: [], loans: [], installmentReceipts: [], settings: { monthlyRatePerShare: 0 } } as never;
  const text = buildDailyReport(data, '2026-12-16');
  assert.match(text, /همه واریزهای مقرر ماهیانه به‌موقع است/);
  assert.match(text, /قسط معوقی نیست/);
  assert.ok(buildDailyReportChunks(data, '2026-12-16').every((c) => c.length <= REPORT_CHUNK_CHARS + 200));
});

test('گزارش: عضو با کسری واریز نام و مبلغ را نشان می‌دهد', () => {
  const data = {
    members: [{ id: 'm1', fullName: 'علی تست', code: 'A1', shares: 1, status: 'active', joinedAt: '2026-01-01', username: 'ali' }],
    payments: [{ id: 'p1', memberId: 'm1', year: 1405, month: 9, amount: 400, review: 'confirmed' }],
    loans: [],
    installmentReceipts: [],
    settings: { monthlyRatePerShare: 1000, lockedMonths: [] },
  } as never;
  const text = buildDailyReport(data, '2026-12-16');
  assert.match(text, /علی تست \(کد A1\)/);
  assert.match(text, /۶۰۰ ریال/);
  assert.doesNotMatch(text, /ریال ریال/);
});

test('گزارش: جمع‌بندی ماه‌به‌ماه و پیام‌های چندتایی بدون شکستن بلوک نفرات', () => {
  const members = Array.from({ length: 80 }, (_, i) => ({
    id: `m${i}`, fullName: `عضو شمارهٔ ${i}`, code: `C${i}`, shares: 1, status: 'active', joinedAt: '2026-01-01', username: `u${i}`,
  }));
  const payments = members.map((m) => ({ id: `p-${m.id}`, memberId: m.id, year: 1405, month: 9, amount: 400, review: 'confirmed' }));
  const data = { members, payments, loans: [], installmentReceipts: [], settings: { monthlyRatePerShare: 1000, lockedMonths: [] } } as never;
  const chunks = buildDailyReportChunks(data, '2026-12-16');
  assert.ok(chunks.length > 1);
  const all = chunks.join('\n');
  for (let i = 0; i < 80; i += 1) assert.ok(all.includes(`عضو شمارهٔ ${i} (کد C${i})`), `عضو ${i}`);
  assert.ok(chunks.every((c) => c.length <= REPORT_CHUNK_CHARS + 200));
});

test('گزارش: قسط ۳ روز آینده جدا می‌آید و قسط معوق با آن قاطی نمی‌شود', () => {
  const loan = { id: 'وام-01', borrowerName: 'حسن', borrowerType: 'member', memberUsername: 'ali', principal: 10000000, profit: 0, installments: 12, disbursedAt: '2026-11-01', paidInstallments: 0, notes: '', status: 'active' };
  const data = { members: [], payments: [], loans: [loan], installmentReceipts: [], settings: { monthlyRatePerShare: 1000, lockedMonths: [] } } as never;
  const near = loanInstallments(data, '2026-12-28');
  assert.equal(near.overdue.length, 1);
  assert.equal(near.upcoming.length, 1);
  assert.equal(near.upcoming[0].n, 2);
  const text = buildDailyReport(data, '2026-12-28');
  assert.match(text, /قسط‌های ۳ روز آینده/);
  assert.match(text, /قسط ۲ — سررسید/);
  const far = loanInstallments(data, '2026-12-16');
  assert.equal(far.upcoming.length, 0);
});

test('گزارش: قالب جدید — شماره وام، جمع معوق در خط دوم، جداکنندهٔ بین موارد', () => {
  const loan = { id: 'وام-03', borrowerName: 'عضو نمونه ۰۴', borrowerType: 'member', memberUsername: 'ali', principal: 10000000, profit: 0, installments: 12, disbursedAt: '2026-11-01', paidInstallments: 0, notes: '', status: 'active' };
  const loan2 = { ...loan, id: 'وام-04', borrowerName: 'وام‌گیرنده نمونه ۰۱' };
  const data = { members: [], payments: [], loans: [loan, loan2], installmentReceipts: [], settings: { monthlyRatePerShare: 1000, lockedMonths: [] } } as never;
  const text = buildDailyReport(data, '2026-12-28');
  assert.match(text, /🏦 اقساط معوق وام‌ها: ۲ قسط\n— جمع اقساط معوق : /);
  assert.match(text, /۱\. عضو نمونه ۰۴ \(شماره وام-03\)/);
  assert.match(text, /۲\. وام‌گیرنده نمونه ۰۱ \(شماره وام-04\)/);
  assert.match(text, /━━━━━━━━━━━/);
  assert.match(text, /💰 واریزهای مقرر ماهیانه\nعقب‌افتاده: ۰ نفر\n— جمع کسری ۰ ریال/);
  assert.match(text, /همه واریزهای مقرر ماهیانه به‌موقع است/);
});

test('دورهٔ ارسال: روزهای ۱ و ۱۱ و ۲۱ و کلید هر دوره ده‌روزه', () => {
  assert.deepEqual(OVERDUE_SEND_DAYS, [1, 11, 21]);
  const w = (jd: number) => overdueSendWindow(jalaliToISO({ jy: 1405, jm: 9, jd }));
  assert.equal(w(1), w(10));
  assert.notEqual(w(10), w(11));
  assert.equal(w(11), w(20));
  assert.notEqual(w(20), w(21));
  assert.equal(w(21), w(30));
});

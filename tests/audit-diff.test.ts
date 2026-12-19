import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffFund, isReportable } from '../supabase/functions/sync-v2/audit';

const base = () => ({
  settings: { monthlyRatePerShare: 40, cloudUrl: 'x' },
  members: [{ id: 'm1', code: 'N001', fullName: 'A', shares: 1 }],
  payments: [{ id: 'p1', memberId: 'm1', amount: 100, year: 1405, month: 9, review: 'pending', syncedAt: 'old' }],
  loans: [],
  messages: [],
});

test('no change → no rows (sync timestamps are ignored)', () => {
  const a = base();
  const b = base();
  (b.payments[0] as Record<string, unknown>).syncedAt = 'new';
  assert.deepEqual(diffFund(a, b, 'N001'), []);
});

test('new payment by member → INSERT with actor', () => {
  const a = base();
  const b = base();
  b.payments.push({ id: 'p2', memberId: 'm1', amount: 50, year: 1405, month: 10, review: 'pending', syncedAt: null } as never);
  const rows = diffFund(a, b, 'N001');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].operation, 'INSERT');
  assert.equal(rows[0].entity_table, 'fund_state.payments');
  assert.equal(rows[0].entity_id, 'p2');
  assert.equal((rows[0].new_data as { actor: string }).actor, 'N001');
});

test('changed amount → UPDATE lists changed keys only', () => {
  const a = base();
  const b = base();
  b.payments[0].amount = 999;
  const rows = diffFund(a, b, 'ADMIN');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].operation, 'UPDATE');
  assert.deepEqual((rows[0].new_data as { changed: string[] }).changed, ['amount']);
});

test('removed member → DELETE', () => {
  const a = base();
  const b = base();
  b.members = [];
  const rows = diffFund(a, b, 'ADMIN');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].operation, 'DELETE');
});

test('settings change records key names but not values', () => {
  const a = base();
  const b = base();
  b.settings.monthlyRatePerShare = 50;
  const rows = diffFund(a, b, 'ADMIN');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entity_table, 'fund_state.settings');
  const nd = rows[0].new_data as { changed: string[] };
  assert.deepEqual(nd.changed, ['monthlyRatePerShare']);
  assert.equal(JSON.stringify(rows[0]).includes('50'), false);
});

test('viewing/read-marking messages is not reported', () => {
  const a = base();
  const b = base();
  b.messages = [{ id: 'msg1', fromUsername: 'N001', read: true }] as never;
  assert.deepEqual(diffFund(a, b, 'N001'), []);
});

test('non-financial settings (text size, folder, statute) are not reported', () => {
  const a = base();
  const b = base();
  (b.settings as Record<string, unknown>).textSize = 'large';
  (b.settings as Record<string, unknown>).driveFolderId = 'abc';
  assert.deepEqual(diffFund(a, b, 'ADMIN'), []);
});

test('deposit add/delete and balance settings are reported', () => {
  const a = base();
  const b = base();
  b.payments.push({ id: 'p9', memberId: 'm1', amount: 1, year: 1405, month: 11, review: 'pending' } as never);
  (b.settings as Record<string, unknown>).announcedAccountBalance = 5;
  const rows = diffFund(a, b, 'ADMIN');
  assert.equal(rows.length, 2);
  assert.ok(rows.some((r) => r.entity_table === 'fund_state.payments' && r.operation === 'INSERT'));
  assert.ok(rows.some((r) => r.entity_table === 'fund_state.settings'));
});

test('isReportable filters old noise rows', () => {
  assert.equal(isReportable('fund_state.messages', { actor: 'x' }, null), false);
  assert.equal(isReportable('fund_state.session', { actor: 'x' }, null), false);
  assert.equal(isReportable('fund_state.payments', { actor: 'x' }, null), true);
  assert.equal(isReportable('fund_state.settings', { actor: 'x', changed: ['textSize'] }, null), false);
  assert.equal(isReportable('fund_state.settings', { actor: 'x', changed: ['monthlyRatePerShare'] }, null), true);
});

test('فیش قسط: شمارهٔ قسط (از ... به ...) و وام‌گیرنده در خلاصه', () => {
  const a = base();
  a.loans = [{ id: 'وام-13', borrowerName: 'شکراللهی', principal: 500, profit: 100, installments: 10, paidInstallments: 2 }] as never;
  const b = base();
  b.loans = a.loans;
  (b as Record<string, unknown>).installmentReceipts = [{ id: 'rc1', loanId: 'وام-13', amount: 60, date: '2026-12-16', trackingNumber: '01' }];
  const rows = diffFund(a, b, 'ACC');
  const rc = rows.find((r) => r.entity_table === 'fund_state.installmentReceipts');
  assert.ok(rc);
  const sum = (rc!.new_data as { summary: string }).summary;
  assert.match(sum, /فیش قسط · وام وام-13 \(شکراللهی\) · 60 ریال · تاریخ 2026-12-16 · پیگیری 01 · قسط 3 \(از 2 به 3\)/);
});

test('مانده در حساب: مبلغ قبل و بعد با تفاوت، حتی ۱ ریال', () => {
  const a = base();
  (a.settings as Record<string, unknown>).announcedAccountBalance = 1000;
  const b = base();
  (b.settings as Record<string, unknown>).announcedAccountBalance = 1001;
  const rows = diffFund(a, b, 'ACC');
  const nd = rows[0].new_data as { from: number; to: number; summary: string; changed: string[] };
  assert.equal(nd.from, 1000);
  assert.equal(nd.to, 1001);
  assert.deepEqual(nd.changed, ['announcedAccountBalance']);
  assert.match(nd.summary, /از 1000 به 1001 ریال \(تفاوت \+1\)/);
});

test('واریزی: نام عضو و تاریخ واریز در خلاصه', () => {
  const a = base();
  const b = base();
  b.payments.push({ id: 'p5', memberId: 'm1', amount: 40, year: 1405, month: 9, depositDate: '2026-12-10' } as never);
  const rows = diffFund(a, b, 'ACC');
  const sum = (rows[0].new_data as { summary: string }).summary;
  assert.match(sum, /واریزی N001 — A · 40 ریال · 1405\/9 · تاریخ واریز 2026-12-10/);
});

test('وام: تغییر شمار قسط دستی، شمارهٔ قبل و بعد ثبت می‌شود', () => {
  const a = base();
  a.loans = [{ id: 'وام-05', borrowerName: 'X', principal: 100, profit: 0, installments: 10, paidInstallments: 6 }] as never;
  const b = base();
  b.loans = [{ ...(a.loans[0] as object), paidInstallments: 7 }] as never;
  const rows = diffFund(a, b, 'ACC');
  const nd = rows[0].new_data as { paid_from: number; paid_to: number };
  assert.equal(nd.paid_from, 6);
  assert.equal(nd.paid_to, 7);
});

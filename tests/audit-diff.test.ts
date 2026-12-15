import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffFund, loginRow } from '../supabase/functions/sync-v2/audit';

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

test('login row', () => {
  const r = loginRow('ADMIN');
  assert.equal(r.operation, 'LOGIN');
  assert.equal((r.new_data as { actor: string }).actor, 'ADMIN');
});

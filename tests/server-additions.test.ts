import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeServerAdditions, syncedIds } from '../src/shared/utils/cloud';

const doc = () => ({
  members: [{ id: 'm1', phone: '', profileCompletedAt: null as string | null }],
  payments: [{ id: 'p1', review: 'pending' }, { id: 'p2', review: 'confirmed' }],
  loanRequests: [] as { id: string; status: string }[],
  messages: [{ id: 'x1' }],
});

test('ثبت تازهٔ عضو با ارسال حسابدار پاک نمی‌شود', () => {
  const local = doc();
  const server = doc();
  server.payments.push({ id: 'p3', review: 'pending' });
  server.loanRequests.push({ id: 'r1', status: 'pending' });
  server.messages.push({ id: 'x2' });
  server.members[0] = { id: 'm1', phone: '09', profileCompletedAt: '2026-12-23' };
  const out = mergeServerAdditions(local, server, syncedIds(doc()));
  assert.deepEqual(out.payments.map((p) => p.id), ['p1', 'p2', 'p3']);
  assert.equal(out.loanRequests.length, 1);
  assert.equal(out.messages.length, 2);
  assert.equal(out.members[0].phone, '09');
});

test('موردی که حسابدار حذف کرده دوباره برنمی‌گردد', () => {
  const local = { ...doc(), payments: [] as { id: string; review: string }[], messages: [] as { id: string }[] };
  assert.equal(mergeServerAdditions(local, doc(), syncedIds(doc())), local);
});

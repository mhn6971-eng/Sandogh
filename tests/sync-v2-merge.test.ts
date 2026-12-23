import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeForMember, mergeForStaff } from '../supabase/functions/sync-v2/merge';
import { readFileSync } from 'node:fs';

const server = () => ({
  members: [
    { id: 'm1', username: 'N001', phone: '1', fullName: 'A' },
    { id: 'm2', username: 'N002', phone: '2', fullName: 'B' },
  ],
  loans: [{ id: 'l1', memberUsername: 'N002' }],
  payments: [
    { id: 'p1', memberId: 'm1', amount: 10, review: 'approved' },
    { id: 'p2', memberId: 'm2', amount: 20, review: 'pending' },
  ],
  messages: [{ id: 'x1', fromMemberId: 'm2', toMemberId: 'm1', body: 'hi' }],
  accounts: [{ username: 'N001', passwordHash: 'HASH' }],
  settings: { s: 1 },
});

test('member cannot change other members, loans or reviewed own payments', () => {
  const s = server();
  const client = {
    ...s,
    members: [
      { id: 'm1', username: 'N001', phone: '999', fullName: 'A2' },
      { id: 'm2', username: 'N002', phone: 'HACK', fullName: 'HACK' },
    ],
    loans: [],
    payments: [
      { id: 'p1', memberId: 'm1', amount: 1, review: 'pending' },
      { id: 'p2', memberId: 'm2', amount: 999, review: 'approved' },
    ],
  };
  const out = mergeForMember(s, client, 'N001')!;
  assert.equal(out.members[0].phone, '999'); // own profile field allowed
  assert.equal(out.members[0].fullName, 'A2');
  assert.equal(out.members[1].phone, '2'); // other member untouched
  assert.equal(out.loans.length, 1);
  assert.deepEqual(out.payments.find((p: any) => p.id === 'p1'), s.payments[0]); // reviewed, kept
  assert.deepEqual(out.payments.find((p: any) => p.id === 'p2'), s.payments[1]); // other member's kept
});

test('member can add new own payment and new own message only', () => {
  const s = server();
  const client = {
    ...s,
    payments: [...s.payments, { id: 'p9', memberId: 'm1', amount: 5, review: 'pending' }, { id: 'p10', memberId: 'm2', amount: 5 }],
    messages: [...s.messages, { id: 'x2', fromMemberId: 'm1', toMemberId: 'm2', body: 'ok' }, { id: 'x3', fromMemberId: 'm2', body: 'spoof' }],
  };
  const out = mergeForMember(s, client, 'N001')!;
  assert.ok(out.payments.some((p: any) => p.id === 'p9'));
  assert.ok(!out.payments.some((p: any) => p.id === 'p10'));
  assert.ok(out.messages.some((m: any) => m.id === 'x2'));
  assert.ok(!out.messages.some((m: any) => m.id === 'x3'));
});

test('member cannot approve their own new payment', () => {
  const s = server();
  const client = { ...s, payments: [...s.payments, { id: 'p9', memberId: 'm1', amount: 5, review: 'confirmed', bankMatched: true }] };
  const added = mergeForMember(s, client, 'N001')!.payments.find((p: any) => p.id === 'p9');
  assert.equal(added.review, 'pending');
  assert.equal(added.bankMatched, false);
});

test('member without a record gets null', () => {
  assert.equal(mergeForMember(server(), server(), 'N999'), null);
});

test('staff merge keeps server accounts (hashes)', () => {
  const s = server();
  const out = mergeForStaff(s, { ...s, accounts: [{ username: 'N001', passwordHash: 'NEW' }], loans: [] });
  assert.equal(out.accounts[0].passwordHash, 'HASH');
  assert.deepEqual(out.loans, []);
});

test('merge.ts and index.ts keep identical rule code', () => {
  const pick = (src: string) => src.slice(src.indexOf('const arr = '));
  const m = readFileSync('supabase/functions/sync-v2/merge.ts', 'utf8');
  const i = readFileSync('supabase/functions/sync-v2/index.ts', 'utf8');
  const body = pick(m).replace(/export /g, '');
  assert.ok(i.includes(body.trim()), 'index.ts must contain the same merge code as merge.ts');
});

test('member can only add their own loan request, always pending', () => {
  const s = { ...server(), loanRequests: [{ id: 'r1', memberId: 'm1', status: 'rejected', reason: 'x' }] };
  const client = {
    ...s,
    loanRequests: [
      { id: 'r1', memberId: 'm1', status: 'approved', reason: null },
      { id: 'r2', memberId: 'm1', status: 'approved', reason: null },
      { id: 'r3', memberId: 'm2', status: 'pending', reason: null },
    ],
  };
  const out = mergeForMember(s, client, 'N001')!;
  assert.deepEqual(
    out.loanRequests.map((r: any) => [r.id, r.status]),
    [['r2', 'pending'], ['r1', 'rejected']],
  );
});

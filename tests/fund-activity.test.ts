import { test } from 'node:test';
import assert from 'node:assert/strict';

import { activityLines, faSummary, isMoneyRow, tehranWhen, type ActivityRow } from '../src/shared/domain/fund-activity';

const row = (over: Partial<ActivityRow>): ActivityRow => ({
  id: 1,
  occurred_at: '2026-12-16T06:30:00.000Z',
  actor_name: 'حسابدار',
  actor_role: 'accountant',
  entity_table: 'fund_state.installmentReceipts',
  operation: 'INSERT',
  old_data: null,
  new_data: { summary: 'فیش قسط · وام وام-13 · 60000000 ریال' },
  ...over,
});

test('فقط تغییرهای مبلغی می‌آیند؛ تنظیمات بدون مانده حذف می‌شود', () => {
  assert.equal(isMoneyRow(row({})), true);
  assert.equal(isMoneyRow(row({ entity_table: 'fund_state.members' })), false);
  assert.equal(isMoneyRow(row({ entity_table: 'fund_state.settings', new_data: { changed: ['fundName'] } })), false);
  assert.equal(isMoneyRow(row({ entity_table: 'fund_state.settings', new_data: { changed: ['announcedAccountBalance'] } })), true);
});

test('زمان تهران: ۰۶:۳۰ UTC می‌شود ۱۰:۰۰ به وقت تهران با تاریخ شمسی', () => {
  // ۱۶ دسامبر ۲۰۲۶ = ۲۵ آذر ۱۴۰۵؛ تهران = UTC+۳:۳۰
  assert.equal(tehranWhen('2026-12-16T06:30:00.000Z'), '۱۴۰۵/۰۹/۲۵ — ساعت ۱۰:۰۰');
});

test('عددهای بلند با جداکنندهٔ فارسی و بقیه فارسی', () => {
  assert.equal(faSummary('وام-13 · 60000000 ریال'), 'وام-۱۳ · ۶۰٬۰۰۰٬۰۰۰ ریال');
});

test('خط تراکنش: مرتب از جدید به قدیم، با نوع، متن و ثبت‌کننده', () => {
  const lines = activityLines([
    row({ id: 1, occurred_at: '2026-12-15T10:00:00.000Z' }),
    row({ id: 2, occurred_at: '2026-12-16T06:30:00.000Z', entity_table: 'fund_state.settings', new_data: { changed: ['announcedAccountBalance'], summary: 'مانده در حساب' }, operation: 'UPDATE' }),
  ]);
  assert.equal(lines[0].id, 2);
  assert.equal(lines[0].isBalance, true);
  assert.equal(lines[0].text, 'مانده صندوق: مانده در حساب — تغییر کرد');
  assert.equal(lines[1].actor, 'حسابدار');
  assert.equal(lines[1].text, 'فیش قسط · وام وام-۱۳ · ۶۰٬۰۰۰٬۰۰۰ ریال — ثبت شد');
});

test('تاریخ ISO در خلاصه شمسی می‌شود و مبلغ‌ها سه‌رقمی جدا', () => {
  assert.equal(faSummary('تاریخ 2026-12-16 · 60000000 ریال'), 'تاریخ ۱۴۰۵/۰۹/۲۵ · ۶۰٬۰۰۰٬۰۰۰ ریال');
});

import { feedItems } from '../src/shared/domain/fund-activity';

test('فید: جدیدترین بالا، نوع، شماره وام و قسط، و مانده حساب بعد از هر تراکنش', () => {
  const feed = feedItems([
    row({ id: 1, occurred_at: '2026-12-15T10:00:00.000Z', entity_table: 'fund_state.settings', operation: 'UPDATE', old_data: null, new_data: { changed: ['announcedAccountBalance'], from: 1000, to: 2000, summary: 'x' } }),
    row({ id: 2, occurred_at: '2026-12-16T06:30:00.000Z', new_data: { actor: 'A', summary: 'فیش قسط · وام وام-05 (عضو نمونه ۰۵) · 360000000 ریال · تاریخ 2026-12-16 · قسط 10 (از 9 به 10)' } }),
    row({ id: 3, occurred_at: '2026-12-17T06:30:00.000Z', entity_table: 'fund_state.expenses', new_data: { summary: 'هزینه «چای» · 5000 ریال · 2026-12-17' } }),
  ]);
  assert.deepEqual(feed.map((f) => f.id), [3, 2, 1]);
  const receipt = feed[1];
  assert.equal(receipt.kind, 'deposit');
  assert.equal(receipt.typeLabel, 'واریز');
  assert.equal(receipt.title, 'پرداخت قسط - قسط 10');
  assert.equal(receipt.loanId, 'وام-05');
  assert.equal(receipt.borrower, 'عضو نمونه ۰۵');
  assert.equal(receipt.signedAmount, 360000000);
  assert.equal(receipt.accountAfter, 2000);
  const expense = feed[0];
  assert.equal(expense.kind, 'withdrawal');
  assert.equal(expense.signedAmount, -5000);
  assert.equal(expense.accountAfter, 2000);
  assert.equal(feed[2].accountAfter, 2000);
  assert.equal(feed[2].signedAmount, 1000);
});

test('ویرایش فقط تصویر فیش، تراکنش پولی نمی‌سازد (وام-۱۸: یک فیش، یک تراکنش)', () => {
  const insert = row({ id: 91, operation: 'INSERT', new_data: { summary: 'فیش قسط · وام وام-18 · 600000000 ریال' } });
  const imgEdit = (id: number) =>
    row({
      id,
      operation: 'UPDATE',
      old_data: { summary: 'فیش قسط · وام وام-18 · 600000000 ریال' },
      new_data: { summary: 'فیش قسط · وام وام-18 · 600000000 ریال', changed: ['receiptImage'] },
    });
  assert.equal(isMoneyRow(imgEdit(93)), false);
  const lines = activityLines([insert, imgEdit(93), imgEdit(94)]);
  assert.equal(lines.length, 1);
});

test('ویرایش مبلغ فیش همچنان تراکنش پولی است', () => {
  assert.equal(
    isMoneyRow(row({ operation: 'UPDATE', new_data: { summary: 'x', changed: ['amount'] } })),
    true,
  );
});

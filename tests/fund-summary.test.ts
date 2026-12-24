import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPercent } from '../src/shared/utils/format';
import { seedData } from './fixtures/demo-seed';
import { defaultShareMonth, fundPosition, fundSummaryOf, profitOfShares, profitPercent, perSharePosition, perSharePositionFromSummary } from '../src/shared/domain/calc';

// اعضا فقط «هر سهم» می‌بینند: باید با محاسبهٔ کامل صندوق یکی باشد
test('member per-share numbers match the full-fund calculation', () => {
  const data = seedData();
  const today = '2026-12-06';
  const summary = fundSummaryOf(data, today);
  for (const [y, m] of [[1405, 9], [1405, 12], [1406, 3], [1406, 8]] as const) {
    const full = perSharePosition(data, y, m, today);
    const fromSummary = perSharePositionFromSummary(summary, data.settings, y, m);
    assert.equal(fromSummary.contrib, full.contrib, `contrib ${y}/${m}`);
    assert.equal(fromSummary.value, full.value, `value ${y}/${m}`);
    assert.equal(fromSummary.netProfit, full.netProfit, `netProfit ${y}/${m}`);
    assert.equal(fromSummary.totalShares, full.totalShares);
  }
});

// عددهای شیت ۰۹ فایل اکسل دی ۱۴۰۵: F5 = 47,392,590,000 · جمع واریزی = 21,050,000,000 · ۲۲ سهم
test('سود محاسباتی عضو با خانهٔ B9 شیت ۰۹ یکی است', () => {
  const surplus = 47_392_590_000 - 21_050_000_000;
  assert.equal(profitOfShares(surplus, 22, 1), 1_197_390_455);
  assert.equal(955_000_000 + profitOfShares(surplus, 22, 1), 2_152_390_455); // F9
  assert.equal(profitOfShares(surplus, 22, 2), 2_394_780_909);
});

test('درصد سود = سود ÷ واریزی', () => {
  assert.equal(formatPercent(profitPercent(1_197_390_455, 955_000_000)!), '۱۲۵٫۴٪');
  assert.equal(formatPercent(profitPercent(2_394_780_909, 1_910_000_000)!), '۱۲۵٫۴٪'); // دوسهمی: همان درصد
  assert.equal(formatPercent(profitPercent(1_197_390_455, 995_000_000)!), '۱۲۰٫۳٪');
  assert.equal(formatPercent(100), '۱۰۰٪');
  assert.equal(formatPercent(-0.01), '۰٪');
  assert.equal(formatPercent(profitPercent(47_392_590_000 - 21_050_000_000, 21_050_000_000)!), '۱۲۵٫۱٪'); // سود کل صندوق
  assert.equal(profitPercent(5, 0), null);
});

test('جمع سود همهٔ اعضا از خلاصهٔ صندوق = مازاد صندوق', () => {
  const data = seedData();
  const s = fundSummaryOf(data, '2026-12-06');
  const total = data.members.reduce((sum, m) => sum + profitOfShares(s.surplus!, s.totalShares, m.shares), 0);
  assert.ok(Math.abs(total - fundPosition(data, '2026-12-06').surplus) <= data.members.length);
});

test('ماه پیش‌فرض هر سهم فقط وقتی جلو می‌رود که همه واریز کرده باشند', () => {
  const data = seedData();
  const pay = (month: number, ids: string[]) => ids.map((id) => ({ ...data.payments[0], id: `t-${month}-${id}`, memberId: id, year: 1405, month, amount: 40_000_000, review: 'confirmed' as const }));
  const all = data.members.filter((m) => m.status === 'active').map((m) => m.id);
  assert.deepEqual(defaultShareMonth({ ...data, payments: [...pay(9, all), ...pay(10, all.slice(0, 1))] }, '2026-12-23'), { y: 1405, m: 9 });
  assert.deepEqual(defaultShareMonth({ ...data, payments: [...pay(9, all), ...pay(10, all)] }, '2026-12-23'), { y: 1405, m: 10 });
  assert.deepEqual(defaultShareMonth({ ...data, payments: [] }, '2026-12-23'), { y: 1405, m: 9 });
});

test('summary carries no member names or personal fields', () => {
  const summary = fundSummaryOf(seedData(), '2026-12-06');
  assert.deepEqual(Object.keys(summary).sort(), ['activeMembers', 'asOf', 'contractualProfit', 'surplus', 'totalShares', 'value']);
});

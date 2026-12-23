import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from './fixtures/demo-seed';
import { fundSummaryOf, perSharePosition, perSharePositionFromSummary } from '../src/shared/domain/calc';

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

test('summary carries no member names or personal fields', () => {
  const summary = fundSummaryOf(seedData(), '2026-12-06');
  assert.deepEqual(Object.keys(summary).sort(), ['activeMembers', 'asOf', 'contractualProfit', 'surplus', 'totalShares', 'value']);
});

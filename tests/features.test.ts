import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES } from '../src/shared/config/features';

test('Supabase auth flag is off by default (no behavior change until tested)', () => {
  assert.equal(FEATURES.SUPABASE_AUTH, false);
});

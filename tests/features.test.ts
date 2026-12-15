import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES } from '../src/shared/config/features';

test('Supabase auth is on by default (no browser override in tests)', () => {
  assert.equal(FEATURES.SUPABASE_AUTH, true);
});

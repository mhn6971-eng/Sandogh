import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authEmail, baseUrl } from '../src/shared/utils/supabase-auth';
import { syncV2Url } from '../src/shared/utils/cloud';

test('login email alias is case-insensitive and uses the members domain', () => {
  assert.equal(authEmail('N017'), 'n017@members.shabzendeh.invalid');
  assert.equal(authEmail(' Admin '), 'admin@members.shabzendeh.invalid');
  assert.equal(authEmail('MODIR1'), authEmail('modir1'));
});

test('project URL is normalized without trailing slashes', () => {
  assert.equal(baseUrl('https://x.supabase.co//'), 'https://x.supabase.co');
  assert.equal(syncV2Url('https://x.supabase.co/'), 'https://x.supabase.co/functions/v1/sync-v2');
});

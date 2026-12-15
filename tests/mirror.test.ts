import assert from 'node:assert/strict';
import { currentSiteIndex, fallbackOrder, SITE_ADDRESSES } from '../src/shared/domain/mirror';

// شناسایی آدرس فعلی
assert.equal(currentSiteIndex('https://mhn6971-eng.github.io/Sandogh/shazendehdaran'), 0, 'primary path');
assert.equal(currentSiteIndex('https://sandogh-backup.mhn6971.workers.dev/some/page'), 1, 'backup origin');
assert.equal(currentSiteIndex('http://localhost:8081/'), -1, 'dev/local is not a mirror');
assert.equal(currentSiteIndex('not a url'), -1, 'invalid href');

// ترتیب امتحان آدرس‌های بعدی
assert.deepEqual(fallbackOrder(0), [1]);
assert.deepEqual(fallbackOrder(1), [0]);
assert.equal(SITE_ADDRESSES.length, 2);

console.log('mirror tests passed ✓');

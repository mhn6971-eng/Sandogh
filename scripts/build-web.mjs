/**
 * ساخت خروجی وب برای انتشار:
 * ۱) قالب +html.tsx (فقط توسعه) موقتاً کنار می‌رود تا اسکریپت‌ها تزریق شوند
 * ۲) expo export --platform web
 * ۳) تزریق تگ‌های فارسی/RTL + PWA (scripts/postbuild-web.mjs)
 */

import { execSync } from 'node:child_process';
import { renameSync } from 'node:fs';

const htmlPath = 'src/app/+html.tsx';
const parked = 'src/app/+html.tsx.dev-only';

renameSync(htmlPath, parked);
try {
  execSync('npx expo export --platform web', { stdio: 'inherit' });
} finally {
  renameSync(parked, htmlPath);
}

execSync('node scripts/postbuild-web.mjs', { stdio: 'inherit' });
console.log('build-web: خروجی آماده است در dist/');

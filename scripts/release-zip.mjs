/**
 * ساخت بستهٔ دانلود نسخهٔ وب (release/sandogh-web-v2.zip) از خروجی dist
 * نکته: نقشه‌های source map در بسته قرار نمی‌گیرند.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const outDir = 'release';
const stage = join(outDir, '_zip_stage');

if (!existsSync(dist)) {
  console.error('release-zip: ابتدا build-web.mjs را اجرا کنید (dist موجود نیست).');
  process.exit(1);
}

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
cpSync(dist, stage, { recursive: true });

// حذف source mapها از بسته
const strip = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) strip(p);
    else if (name.endsWith('.map')) unlinkSync(p);
  }
};
strip(stage);

mkdirSync(outDir, { recursive: true });
const zipPath = join(outDir, 'sandogh-web-v2.zip');
rmSync(zipPath, { force: true });

const { execFileSync } = await import('node:child_process');
execFileSync('zip', ['-qr', join(process.cwd(), zipPath), '.'], { cwd: stage });
rmSync(stage, { recursive: true, force: true });
console.log('release-zip:', zipPath, 'ساخته شد');

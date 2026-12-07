/**
 * تزریق تگ‌های فارسی/راست‌به‌چپ + PWA به HTMLهای خروجی «expo export».
 * قالب +html.tsx فقط برای توسعه است؛ در ساخت نهایی حذف می‌شود تا اسکریپت‌ها تزریق شوند
 * (با قالب سفارشی، اسکریپت‌های هیدراته توسط Expo تزریق نمی‌شوند).
 *
 * محیط: EXPO_BASE_URL (اختیاری) — پیشوند زیرمسیر مثل /Sandogh
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.env.EXPO_BASE_URL || '').replace(/\/+$/, '');
const dist = 'dist';
// زمان ساخت — در version.json و window.__SANDOGH_BUILD__ (برای بررسی خودکار نسخه) یکی است
const builtAt = new Date().toISOString();
const buildTag = `<script>window.__SANDOGH_BUILD__='${builtAt}';</script>`;

const headTags = [
  `<link rel="manifest" href="${base}/manifest.json" />`,
  '<meta name="theme-color" content="#0F766E" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
  '<meta name="apple-mobile-web-app-title" content="شب‌زنده‌داران" />',
  `<link rel="apple-touch-icon" href="${base}/apple-touch-icon.png" />`,
  '<style id="expo-reset">#root,body,html{height:100%}body{overflow:hidden}#root{display:flex}</style>',
].join('');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

let count = 0;
for (const file of walk(dist)) {
  if (!file.endsWith('.html')) continue;
  let html = readFileSync(file, 'utf-8');
  // تگ html → فارسی/راست‌به‌چپ
  html = html.replace(/<html([^>]*)>/, (m, attrs) => {
    const cleaned = attrs.replace(/\s(lang|dir)="[^"]*"/g, '');
    return `<html${cleaned} lang="fa" dir="rtl">`;
  });
  // تگ‌های PWA داخل head (فقط یک بار)
  if (!html.includes('rel="manifest"')) {
    html = html.replace('<head>', `<head>${headTags}`);
  }
  // نشانهٔ نسخهٔ ساخت (برای بررسی خودکار هر ۵ دقیقه)
  if (!html.includes('__SANDOGH_BUILD__')) {
    html = html.replace('<head>', `<head>${buildTag}`);
  }
  writeFileSync(file, html);
  count += 1;
}

// manifest: مسیرها با پیشوند زیرمسیر
{
  const manifestPath = join(dist, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
  const prefix = (p) => (p.startsWith('/') && !p.startsWith(base + '/') ? `${base}${p}` : p);
  manifest.start_url = prefix(manifest.start_url || '/');
  manifest.scope = prefix(manifest.scope || '/');
  for (const icon of manifest.icons ?? []) icon.src = prefix(icon.src);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}

// نسخهٔ ساخت (برای دکمهٔ «بروزرسانی برنامه» + بررسی خودکار)
writeFileSync(
  join(dist, 'version.json'),
  JSON.stringify(
    {
      builtAt,
      commit: process.env.GITHUB_SHA ? String(process.env.GITHUB_SHA).slice(0, 7) : 'local',
    },
    null,
    2,
  ),
);

console.log(`postbuild-web: ${count} HTML تزریق شد (base="${base || '/'}")`);

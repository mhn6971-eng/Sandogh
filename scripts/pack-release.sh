#!/usr/bin/env bash
# ساخت فایل کامل یک نسخه برای پوشهٔ گوگل‌درایو: کد + سایت آماده (docs/).
# اجرا: scripts/pack-release.sh 1405-10-03   خروجی: dist/sandogh-1405-10-03.zip
# فقط فایل‌های commitشده می‌آیند؛ دانلودهای Drive و فایل‌های محلی وارد zip نمی‌شوند.
set -euo pipefail
cd "$(dirname "$0")/.."
name="sandogh-${1:?تاریخ شمسی لازم است، مثل 1405-10-03}"
mkdir -p dist
rm -f "dist/$name.zip"
git archive --format=zip --prefix="$name/" -o "dist/$name.zip" HEAD -- . \
  ':(exclude)archive' ':(exclude)release' ':(exclude)PROMPT-BOT.md' ':(exclude)cloudflare-placeholder'
echo "dist/$name.zip"

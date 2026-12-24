# صندوق قرض‌الحسنهٔ شب‌زنده‌داران

برنامهٔ فارسی و راست‌به‌چپ برای مدیریت صندوق: واریز ماهانه، وام و اقساط، معوق‌ها، سود هر سهم، هزینه‌ها، چاپ و ورود و خروج اکسل. با Expo ساخته شده و در مرورگر گوشی و کامپیوتر اجرا می‌شود.

- **پرامپت و همهٔ قانون‌ها:** [`MASTER-PROMPT.md`](MASTER-PROMPT.md)
- **تاریخچهٔ تغییرات:** [`CHANGELOG.md`](CHANGELOG.md)
- **راهنمای ورود و نصب:** [`dev-docs/LOGIN-GUIDE-FA.md`](dev-docs/LOGIN-GUIDE-FA.md)

## سایت‌ها

1. https://mhn6971-eng.github.io/Sandogh/
2. https://sandogh-backup.mhn6971.workers.dev/
3. https://superlative-pegasus-458f72.netlify.app/

## اجرا و آزمون

```bash
npm ci
EXPO_BASE_URL=/ node scripts/build-web.mjs     # خروجی سایت در dist/
for f in tests/*.test.ts; do npx tsx --tsconfig tsconfig.json "$f" || break; done
npx tsc --noEmit
npx eslint src tests cloudflare public/sw.js scripts
```

پوشهٔ `docs/` سایت آماده است و خودکار ساخته می‌شود؛ دستی ویرایش نشود.

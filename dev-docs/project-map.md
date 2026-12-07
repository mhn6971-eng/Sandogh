# نقشهٔ پروژه — صندوق قرض‌الحسنه شب‌زنده‌داران

> این سند «نقشهٔ راه» پروژه است: هر قسمت کجاست و چه می‌کند. به‌روزرسانی این سند بخشی از هر تغییر است.

## نقشهٔ سریع

| قسمت | کجاست |
| --- | --- |
| 🖥 صفحه‌ها | `src/app/` (روت‌ها) + `src/sections/` (محتوا) |
| 🧮 محاسبات مالی | `src/shared/domain/calc.ts` |
| 🎨 ظاهر و رنگ | `src/theme/` |
| 💾 ذخیرهٔ داده | `src/shared/domain/storage.ts` (localStorage در وب) |
| 📄 خروجی PDF | `src/shared/utils/pdf-core.ts` + `pdf.ts` + `pdf-button.tsx` |
| 📤 ارسال به بله | `src/shared/utils/bale.ts` + دکمهٔ «ارسال» در `pdf-button.tsx` (تنظیمات: صفحهٔ «تنظیمات» فقط حسابدار) |
| 🗂 تفکیک‌ها و پیام‌ها | `src/sections/breakdown/` (تفکیک وام/واریز) + `src/sections/messages/` |
| 🧪 آزمون‌ها | `tests/` (با `tsx` اجرا می‌شوند) |
| 📱 PWA | `public/manifest.json` + `public/sw.js` |
| ✅ نمای گوشی | `screen-header.tsx` + کارت‌های جمع‌وجور |
| 🔀 صفحه‌بندی و تب‌ها (ناوبری) | `src/app/` |
| ✅ آزمون‌های محاسباتی | `tests/calc.test.ts` |

## ساختار کامل

```
src/
├── app/                          🔀 ناوبری — فقط روت‌ها
│   ├── _layout.tsx                   لایهٔ ریشه (ذخیره‌سازی + تم)
│   ├── index.tsx                     صفحهٔ ورود («/»)
│   └── (tabs)/
│       ├── _layout.tsx               نوار تب‌های پایین (اسکرول افقی)
│       ├── home.tsx                  → members
│       ├── payments.tsx              → واریز ماهانه (ثبت + گزارش، ادغام‌شده)
│       ├── member-report.tsx         → گزارش عضو
│       ├── loans.tsx                 → وام‌ها
│       ├── expenses.tsx              → هزینه‌ها
│       ├── balance.tsx               → موجودی ماه بعد
│       └── cash.tsx                  → پول همین ماه
│
├── sections/                     📁 هر قسمت، کد مخصوص خودش
│   ├── login/LoginScreen.tsx        صفحهٔ ورود — لوگو + خوش‌آمد
│   ├── members/MembersScreen.tsx     «اعضا» — فقط اطلاعات + خروجی PDF؛ کد عضو (=نام کاربری) فقط‌خواندنی
│   ├── payments/PaymentsScreen.tsx   «واریز ماهانه» — ثبت واریز + گزارش ماه (خلاصه + فهرست اعضا) + خروجی PDF
│   ├── payments/MemberPaymentPanel.tsx پنل ثبت/تاریخچهٔ واریز هر عضو + تأیید حسابدار
│   └── member-report/MemberReportScreen.tsx «گزارش عضو» — وضعیت ماه + کارت بدهی وام
│   └── loans/LoansScreen.tsx        «وام‌ها» — ۱۸ وام، طرح اقساط، معوق
│   └── expenses/ExpensesScreen.tsx  «هزینه‌ها»
│   └── balance/BalanceScreen.tsx    «موجودی ماه بعد» (اصل + طلب − هزینه)
│   └── cash/CashScreen.tsx          «پول همین ماه» (ورودی/خروجی/پول احتمالی)
│
├── shared/                       📁 مشترک بین قسمت‌ها
│   ├── components/
│   │   ├── ui.tsx                    دکمه، کارت، فیلد، جدول راه‌راه، Pill
│   │   ├── screen-header.tsx         سربرگ واکنش‌گرا (موبایل/دسکتاپ)
│   │   ├── select-field.tsx          فیلد انتخابی کشویی
│   │   ├── jalali-date-picker.tsx    تقویم شمسی
│   │   ├── month-year-picker.tsx     انتخاب ماه/سال شمسی (کشویی)
│   │   ├── member-picker.tsx         انتخاب عضو با جستجو
│   │   ├── pdf-button.tsx            دکمهٔ خروجی + PdfPreviewModal (پیش‌نمایش درون‌برنامه) + ExportHeader
│   │   ├── status-pill.tsx           Pill وضعیت رنگی
│   │   ├── sync-button.tsx           دکمهٔ کوچک «بروزرسانی» همهٔ صفحات
│   │   ├── tab-bar.tsx               نوار تب‌های پایین (اسکرول چپ‌و‌راست)
│   │   └── themed-*.tsx              متن/ویو با تم
│   ├── domain/
│   │   ├── calc.ts                   ⭐ قلب محاسباتی مالی (واریز/گزارش/وام/موجودی/پول ماه)
│   │   ├── auth.tsx                  ورود و نقش‌ها (عضو/مدیر)
│   │   ├── seed.ts                   داده‌های اولیه (اعضا + واریزهای آذر + ۱۸ وام)
│   │   ├── storage.ts                خواندن/نوشتن روی دستگاه (مهاجرت نام کاربری = کد)
│   │   ├── store.tsx                 وضعیت سراسری + عملیات
│   │   └── types.ts                  مدل‌های داده (Member, Payment, Loan, Expense, …)
│   └── utils/
│       ├── jalali.ts                 تبدیل و قالب‌بندی تاریخ شمسی
│       ├── format.ts                 اعداد ریالی با کاما
│       ├── pdf-core.ts               ⭐ ساخت PDF خالص (تست‌پذیر در Node) از روی تصویر
│       ├── pdf.ts                    html-to-image + exportElementToPdf (URL شیء PDF)
│       ├── backup.ts                 پشتیبان‌گیری/بازیابی فایل JSON
│       └── dialog.ts                 پیام‌ها و تأییدها
│
├── theme/                        🎨 رنگ‌ها، فاصله‌ها (theme.ts, use-theme.ts)
│
archive/prototype-v1/             📦 نسخهٔ ۱ — فقط بایگانی؛ استفاده نمی‌شود
tests/                            🧪 calc.test.ts (۸۰+ آزمون)، pdf.test.ts
google_drive/                     📂 کپی خصوصی اکسل (فقط خواندنی — gitignore)
```

## قواعد مالی (از اکسل — مرجع واحد)

- نرخ هر سهم: **۹۱۵٬۰۰۰٬۰۰۰ ریال** (پایان آبان ۱۴۰۵) و **۴۰٬۰۰۰٬۰۰۰ ریال** (ماه‌های بعد — آذر ۱۴۰۵).
- سود سهم (جدا از واریز): **۴۲۹٬۰۰۰٬۰۰۰ ریال** هر سهم.
- **«سهم از جمع ناخالص» نمایش داده نمی‌شود**.
- ماندهٔ صندوق = «ماندهٔ اعلامی» + اصل بازپرداخت‌نشدهٔ وام‌ها − هزینه‌ها؛ ماندهٔ اعلامی دوباره افزوده نمی‌شود.
- وام = بدهی عضو (جدا و قرمز)؛ سود قراردادی، نقد صندوق و طلب از وام‌گیرندگان هرگز با هم جمع نمی‌شوند.
- قسط = (اصل + سود) ÷ تعداد اقساط؛ مانده = (اقساط − اقساط پرداخت‌شده) × قسط؛ معوق = اقساط سررسیدگذشته تا «روز بررسی».
- فقط واریزی «تأییدشده» روی موجودی می‌نشیند؛ واریزی «اعلامی بدون فیش» مانده را کم نمی‌کند.
- اعداد ریالی با کاما و تاریخ‌ها شمسی.

## نسخهٔ ۱ (آرشیو)

نسخهٔ ۱ در `archive/prototype-v1/` نگهداری می‌شود. هیچ کدی از آن بدون اجازهٔ صریح استفاده نمی‌شود.

## برنامهٔ آینده (فعلاً غیرفعال — فقط ثبت شده)

- بک‌آپ: دستگاه + اینترنت (هاستینگ و گوگل‌درایو)
- ربات بله (فعلاً مهم نیست)
- همگام‌سازی آنلاین (Supabase)

## انتشار وب + افزوده‌های ۱۴۰۵/۰۹/۱۶
- **`docs/`**: فقط خروجی انتشار GitHub Pages (ساخت با `EXPO_BASE_URL=/Sandogh` + `scripts/build-web.mjs` + `scripts/postbuild-web.mjs`)؛ هرگز سند داخلی اینجا نگذارید.
- **`dev-docs/`**: اسناد توسعه (همین فایل) — از docs/ منتقل شد.
- **`.github/workflows/publish-docs.yml`**: با هر push، docs/ بازسازی و commit می‌شود (`[skip ci]`)؛ منبع Pages = شاخه + پوشهٔ docs.
- **`src/sections/receipts/ReceiptsArchiveScreen.tsx`** (`/receipts-archive`): آرشیو رسیدها — فیلتر عضو/ماه/نوع + چاپ تک‌رسید؛ helper: `src/shared/domain/receipts.ts`.
- **`src/sections/loan-calc/LoanCalcScreen.tsx`** (`/loan-calc`): ماشین‌حساب وام — سود/قسط/جدول سررسید؛ helper: `src/shared/domain/loan-calc.ts`.
- **`release/sandogh-web-v2.zip`**: فایل دانلود نسخهٔ وب.
- آزمون: `tests/receipts.test.ts` (مجموعهٔ ۱۰).

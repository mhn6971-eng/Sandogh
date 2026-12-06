# 🗺️ نقشهٔ پروژه — «صندوق شب زنده‌داران»

هر قسمت، کد مخصوص خودش را دارد. وقتی کاری گفته شد، مستقیم به همان پوشه بروید.

## راهنمای سریع

| اگر کار دربارهٔ… | به این پوشه برو |
|---|---|
| 🔐 ورود (نام کاربری/رمز، تیک عضو/مدیر) | `src/sections/login/` |
| 👥 اعضا، سهم‌ها، افزودن/ویرایش عضو | `src/sections/members/` |
| 💰 ثبت واریز ماهانه، فیش، شماره پیگیری | `src/sections/payments/` |
| 📊 گزارش ماهانه (جمع مقرر/واریزی/کسری) | `src/sections/monthly-report/` |
| 👤 گزارش هر عضو، سود قراردادی | `src/sections/member-report/` |
| 🧮 فرمول‌های مالی (مقرر، کسری، کل واریزی، سود) | `src/shared/domain/calc.ts` |
| 📋 داده‌های اولیه (۱۸ عضو، واریزهای آذر) | `src/shared/domain/seed.ts` |
| 💾 ذخیره‌سازی روی دستگاه | `src/shared/domain/storage.ts` + `store.tsx` |
| 📅 تاریخ شمسی و تقویم | `src/shared/utils/jalali.ts` + `src/shared/components/jalali-date-picker.tsx` |
| 🔢 اعداد ریالی و کاما | `src/shared/utils/format.ts` |
| 🎨 رنگ‌ها و ظاهر | `src/theme/` |
| 🔀 صفحه‌بندی و تب‌ها (ناوبری) | `src/app/` |
| ✅ آزمون‌های محاسباتی | `tests/calc.test.ts` |

## ساختار کامل

```
src/
├── app/                          🔀 ناوبری — فقط روت‌ها
│   ├── _layout.tsx                   لایهٔ ریشه (ذخیره‌سازی + تم)
│   └── (tabs)/
│       ├── _layout.tsx               چهار تب پایین
│       ├── index.tsx                 → sections/members
│       ├── payments.tsx              → sections/payments
│       ├── monthly-report.tsx        → sections/monthly-report
│       └── member-report.tsx         → sections/member-report
│
├── sections/                     📁 هر قسمت، کد مخصوص خودش
│   ├── login/LoginScreen.tsx        صفحهٔ ورود («/») — لوگو + خوش‌آمد
│   ├── members/MembersScreen.tsx     صفحهٔ «اعضا» («/home») — فقط اطلاعات + خروجی PDF
│   ├── payments/PaymentsScreen.tsx   «واریزی ماهیانه» — لیست اعضا با پنل بازشونده + خروجی PDF
│   ├── payments/MemberPaymentPanel.tsx پنل ثبت/تاریخچهٔ واریز هر عضو
│   ├── monthly-report/MonthlyReportScreen.tsx
│   └── member-report/MemberReportScreen.tsx
│
├── shared/                       📁 مشترک بین قسمت‌ها
│   ├── components/
│   │   ├── ui.tsx                    دکمه، کارت، فیلد، جدول راه‌راه، Pill
│   │   ├── jalali-date-picker.tsx    تقویم شمسی (برای تاریخ‌ها)
│   │   ├── month-year-picker.tsx     انتخاب ماه/سال شمسی
│   │   ├── member-picker.tsx         انتخاب عضو با جستجو
│   │   ├── pdf-button.tsx            دکمهٔ خروجی PDF + سربرگ ناحیهٔ خروجی (وب)
│   │   ├── tab-bar.tsx               نوار تب‌ها (راست‌به‌چپ)
│   │   └── themed-*.tsx              متن/ویو با تم
│   ├── domain/
│   │   ├── calc.ts                   ⭐ قلب محاسباتی مالی
│   │   ├── auth.tsx                  ورود و نقش‌ها (عضو/مدیر)
│   │   ├── seed.ts                   داده‌های اولیه (اعضا + واریزهای آذر)
│   │   ├── storage.ts                خواندن/نوشتن روی دستگاه
│   │   ├── store.tsx                 وضعیت سراسری + عملیات
│   │   └── types.ts                  مدل‌های داده (Member, Payment, …)
│   └── utils/
│       ├── jalali.ts                 تبدیل و قالب‌بندی تاریخ شمسی
│       ├── format.ts                 اعداد ریالی با کاما
│       ├── pdf.ts                    خروجی PDF چندصفحه‌ای (html2canvas + jsPDF)
│       └── dialog.ts                 پیام‌ها و تأییدها
│
└── theme/                        🎨 ظاهر
    ├── theme.ts                      رنگ‌ها و مقیاس‌ها
    ├── use-theme.ts
    └── global.css

tests/calc.test.ts                آزمون‌های محاسباتی (npx tsx tests/calc.test.ts)
CHANGELOG.md                      تاریخچهٔ تغییرات با تاریخ
docs/project-map.md               همین نقشه
archive/prototype-v1/             نمونهٔ اولیهٔ قبلی (آرشیو — دست نمی‌خورد)
```

## قواعد مالی (خلاصه)

- مبلغ مقرر ماه = تعداد سهم × ۴۰,۰۰۰,۰۰۰ ریال (از آذر ۱۴۰۵)
- کسری ماه = max(۰، مقرر − مجموع واریزی همان ماه)
- کل واریزی عضو = ماندهٔ پایه (سهم‌ها × ۹۱۵,۰۰۰,۰۰۰) + واریزی‌های ماهانه از آذر
- سود قراردادی هر سهم = ۹,۴۳۸,۰۰۰,۰۰۰ ÷ مجموع سهم‌ها — **جدا از واریزی**
- واریز بدون مدرک = «اعلامی»؛ با فیش/سند = «دارای سند»

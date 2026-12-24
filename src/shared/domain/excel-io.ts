/**
 * درون‌ریزی و خروجی فایل اکسل ۱۱ شیتی صندوق (خالص — قابل آزمون).
 * درون‌ریزی دو مرحله دارد: خواندن + فهرست اختلاف‌ها، و بعد ساخت دادهٔ تازه فقط از بخش‌های تأییدشده.
 * پیش‌فرض هیچ رکوردی حذف نمی‌شود (جز با انتخاب صریح «دقیقاً مثل اکسل»)، خانهٔ خالی اکسل چیزی را پاک نمی‌کند و تاریخ یا رسید ساخته نمی‌شود.
 */

import {
  confirmedPreviousCount,
  contractualProfitOf,
  defaultMemberBase,
  defaultShareMonth,
  fundPosition,
  installmentStates,
  isLoanPlanned,
  loanInstallment,
  loanReport,
  overdueList,
  memberBase,
  memberTotalDeposits,
  profitOfShares,
  rateOf,
  recordedShortage,
  scheduledPerShareThrough,
  dueOfMember,
  ERA_START,
  installmentAmount,
  withReceiptPaidCounts,
  withStoredPaidCounts,
} from './calc';
import type { AppData, Expense, InstallmentReceipt, Loan, Member, MonthlyRateChange, Payment, SourceRef } from './types';
import { isoToJalali, JALALI_MONTHS, parseJalaliInput, type ISODate } from '@/shared/utils/jalali';
import { readXlsx, type XlsxOutSheet, type XlsxSheet, type XlsxValue } from '@/shared/utils/xlsx';

export type ImportSection = 'members' | 'deposits' | 'loans' | 'receipts' | 'expenses' | 'bank' | 'rates';

export const IMPORT_SECTION_LABELS: Record<ImportSection, string> = {
  members: 'اعضا',
  deposits: 'واریز ماهیانه',
  loans: 'وام‌ها',
  receipts: 'پرداخت اقساط',
  expenses: 'هزینه‌ها',
  bank: 'موجودی حساب',
  rates: 'نرخ مقرر',
};

/** error = آن ردیف وارد نمی‌شود · warning = وارد می‌شود ولی باید بررسی شود */
export interface ImportIssue {
  level: 'error' | 'warning';
  where: string;
  text: string;
}

export interface ImportDiff {
  section: ImportSection;
  kind: 'add' | 'change' | 'same' | 'app-only' | 'remove';
  title: string;
  details: string[];
}

interface DraftMember extends Pick<Member, 'code' | 'fullName' | 'shares' | 'phone' | 'nationalId'> {
  accountNumber: string;
  cardNumber: string;
  sheba: string;
  source: SourceRef;
}
interface DraftDeposit extends Pick<Payment, 'year' | 'month' | 'amount' | 'depositDate'> {
  code: string;
  receiptPath: string;
  source: SourceRef;
}
type DraftLoan = Pick<Loan, 'id' | 'borrowerName' | 'borrowerType' | 'principal' | 'profit' | 'installments' | 'disbursedAt' | 'paidInstallments' | 'notes'> & {
  memberCode: string | null;
  closedAt: ISODate | null;
  /** فقط در فایلِ خروجیِ خود برنامه؛ در اکسل صندوق هر وام ثبت‌شده، پرداخت‌شده است */
  planned: boolean;
  source: SourceRef;
};
type DraftReceipt = Pick<InstallmentReceipt, 'loanId' | 'date' | 'amount' | 'trackingNumber' | 'notes'> & { installmentNo: number; source: SourceRef };
type DraftExpense = Pick<Expense, 'title' | 'amount' | 'date' | 'notes'> & { source: SourceRef };

export interface FundDraft {
  members: DraftMember[];
  reservedCodes: string[];
  deposits: DraftDeposit[];
  loans: DraftLoan[];
  receipts: DraftReceipt[];
  expenses: DraftExpense[];
  bank: { amount: number; date: ISODate } | null;
  firstRate: number | null;
  rateChanges: MonthlyRateChange[];
  /** شیت‌هایی که سالم خوانده شدند */
  sheets: string[];
  /** عددهای نهایی شیت ۰۹ خود اکسل (B5، F7، F5، B9) — فقط برای مقایسه با نتیجهٔ برنامه */
  totals: FundTotals | null;
  issues: ImportIssue[];
}

export interface FundTotals {
  cash: number;
  receivables: number;
  assets: number;
  profitPerShare: number;
}

const text = (v: XlsxValue | undefined): string => (v === null || v === undefined ? '' : String(v).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim());
const fold = (s: string): string => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim();
const latinDigits = (s: string): string => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const MIN_YEAR = 1380;
const MAX_YEAR = 1450;
const money = (v: number): string => `${v.toLocaleString('en-US')} ریال`;
const shortDate = (iso: ISODate | null): string => {
  if (!iso) return '—';
  const j = isoToJalali(iso);
  return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`;
};

/** شمارهٔ شیت از روی نام: «۰۲-واریز…»، «02 - …» و «2-…» همه ۰۲ هستند */
const sheetNumber = (name: string): string | null => {
  const m = /^\s*(\d{1,2})\s*[-–—_.]/.exec(latinDigits(name));
  return m ? m[1].padStart(2, '0') : null;
};

/** فقط این شیت‌ها ورودی‌اند؛ بقیه گزارش یا راهنما هستند و باز نمی‌شوند (شیت ۰۶ به‌تنهایی بیشترِ حجم فایل است) */
const INPUT_SHEETS = new Set(['01', '02', '04', '05', '08', '09', '10']);

/** خواندن فایل اکسل صندوق؛ خطای باز شدن فایل XlsxError با متن فارسی است */
export const readFundFile = (bytes: Uint8Array): FundDraft => parseFundWorkbook(readXlsx(bytes, (name) => INPUT_SHEETS.has(sheetNumber(name) ?? '')));

/**
 * تاریخ خانهٔ اکسل. قالب درست متن «۱۴۰۵/۰۹/۲۵» است؛ اگر اکسل یا گوگل‌شیت آن را به عدد تبدیل کرده باشد هم خوانده می‌شود:
 * 14050925 · شمارهٔ روزِ تاریخ میلادی · شمارهٔ روزِ «سال ۱۴۰۵ میلادی» که گوگل‌شیت از تایپ ۱۴۰۵/۰۹/۲۵ می‌سازد.
 */
function cellDate(value: XlsxValue | undefined): { iso: ISODate | null; converted: boolean } {
  if (typeof value !== 'number') {
    const iso = parseJalaliInput(text(value));
    const year = iso ? isoToJalali(iso).jy : 0;
    return { iso: year >= MIN_YEAR && year <= MAX_YEAR ? iso : null, converted: false };
  }
  const day = Math.floor(value);
  const compact = /^(1[34]\d\d)(\d\d)(\d\d)$/.exec(String(day));
  if (compact) return { iso: parseJalaliInput(`${compact[1]}/${compact[2]}/${compact[3]}`), converted: true };
  const date = new Date(Date.UTC(1899, 11, 30) + day * 86_400_000);
  if (Number.isNaN(date.getTime())) return { iso: null, converted: true };
  const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  if (y >= MIN_YEAR && y <= MAX_YEAR) return { iso: parseJalaliInput(`${y}/${m}/${d}`), converted: true };
  const gregorian = date.toISOString().slice(0, 10);
  return { iso: y >= 2015 && y <= 2040 ? gregorian : null, converted: true };
}

/** خواندن شیت‌های ورودی (۰۱، ۰۲، ۰۴، ۰۵، ۰۸، ۰۹، ۱۰)؛ شیت‌های گزارشی محاسبه‌ای‌اند و خوانده نمی‌شوند */
export function parseFundWorkbook(sheets: XlsxSheet[]): FundDraft {
  const issues: ImportIssue[] = [];
  const draft: FundDraft = { members: [], reservedCodes: [], deposits: [], loans: [], receipts: [], expenses: [], bank: null, firstRate: null, rateChanges: [], sheets: [], totals: null, issues };

  const open = (prefix: string, headerCell: string, headerWord: string) => {
    const sheet = sheets.find((s) => sheetNumber(s.name) === prefix);
    if (!sheet) {
      issues.push({ level: 'error', where: `شیت ${prefix}`, text: 'این شیت در فایل نیست.' });
      return null;
    }
    if (!fold(text(sheet.cells.get(headerCell))).includes(headerWord)) {
      issues.push({ level: 'error', where: `${sheet.name} · ${headerCell}`, text: `ساختار شیت با قالب صندوق فرق دارد (انتظار: «${headerWord}»)؛ این شیت خوانده نشد.` });
      return null;
    }
    draft.sheets.push(prefix);
    return sheet;
  };
  for (const s of sheets) {
    if (!INPUT_SHEETS.has(sheetNumber(s.name) ?? '')) continue;
    for (const e of s.errors.slice(0, 20)) issues.push({ level: 'warning', where: `${s.name} · ${e.cell}`, text: `خطای فرمول در اکسل: ${e.error}` });
  }

  /** ابزار خواندن یک ردیف؛ هر خطا با نشانی دقیق خانه ثبت می‌شود */
  const rowReader = (sheet: XlsxSheet, row: number) => {
    let ok = true;
    const fail = (col: string, message: string) => {
      ok = false;
      issues.push({ level: 'error', where: `${sheet.name} · ${col}${row}`, text: `${message} این ردیف وارد نمی‌شود.` });
    };
    const get = (col: string) => sheet.cells.get(`${col}${row}`);
    const str = (col: string) => text(get(col));
    return {
      str,
      fail,
      warn: (col: string, message: string) => issues.push({ level: 'warning', where: `${sheet.name} · ${col}${row}`, text: message }),
      ok: () => ok,
      source: { sheet: sheet.name, row } as SourceRef,
      /** عدد صحیح نامنفی (مگر signed)؛ خالی = fallback */
      int: (col: string, label: string, fallback: number | null = null, signed = false): number => {
        const raw = str(col);
        if (!raw && fallback !== null) return fallback;
        const exact = Number(latinDigits(raw).replace(/[,٬\s]/g, '').replace(/(ریال)$/, '').replace('−', '-'));
        // خطای اعشاریِ ناچیزِ حاصلِ فرمول (مثل 354000000.00000006) عدد را نامعتبر نمی‌کند
        const n = Math.abs(exact - Math.round(exact)) < 0.001 ? Math.round(exact) : exact;
        if (!raw || !Number.isFinite(n) || (n < 0 && !signed) || !Number.isInteger(n)) {
          fail(col, `${label} نامعتبر است («${raw}»).`);
          return 0;
        }
        return n;
      },
      date: (col: string, label: string): ISODate | null => {
        const raw = str(col);
        if (!raw) return null;
        const { iso, converted } = cellDate(get(col));
        if (!iso) fail(col, `${label} تاریخ شمسی معتبر نیست («${raw}»).`);
        else if (converted) issues.push({ level: 'warning', where: `${sheet.name} · ${col}${row}`, text: `${label} در اکسل به عدد تبدیل شده است؛ ${shortDate(iso)} خوانده شد. در اکسل آن را دوباره به‌صورت متن بنویسید تا جمع‌های اکسل هم درست شود.` });
        // جمع‌های اکسل تاریخ را به‌صورت متن مقایسه می‌کنند؛ «1405/10/1» بعد از «1405/10/05» حساب می‌شود
        else if (latinDigits(raw).length !== 10) issues.push({ level: 'warning', where: `${sheet.name} · ${col}${row}`, text: `${label} «${raw}» درست خوانده شد، ولی در اکسل آن را ${shortDate(iso)} بنویسید (ماه و روز دو رقمی)؛ وگرنه جمع خود اکسل ممکن است اشتباه شود.` });
        return iso;
      },
    };
  };

  // ۰۱ — اعضا
  const s1 = open('01', 'B3', 'کد عضو');
  const seenCodes = new Set<string>();
  for (let r = 4; s1 && r <= s1.maxRow; r += 1) {
    const row = rowReader(s1, r);
    const code = row.str('B').toUpperCase();
    const fullName = row.str('C');
    if ((!code && !fullName) || fold(row.str('A')) === 'جمع') continue;
    if (!/^N\d{3,}$/.test(code)) {
      if (fullName) row.fail('B', `کد عضو نامعتبر است («${code}»).`);
      continue;
    }
    if (!fullName) {
      draft.reservedCodes.push(code);
      continue;
    }
    if (seenCodes.has(code)) row.fail('B', `کد ${code} تکراری است.`);
    seenCodes.add(code);
    const shares = row.int('D', 'تعداد سهم');
    if (row.ok() && shares < 1) row.fail('D', 'تعداد سهم باید مثبت باشد.');
    if (!row.ok()) continue;
    draft.members.push({
      code,
      fullName,
      shares,
      // خانهٔ عددی صفر اول را می‌اندازد
      phone: /^9\d{9}$/.test(row.str('E')) ? `0${row.str('E')}` : row.str('E'),
      nationalId: /^\d{8,9}$/.test(row.str('F')) ? row.str('F').padStart(10, '0') : row.str('F'),
      accountNumber: row.str('G'),
      cardNumber: row.str('H'),
      sheba: row.str('I'),
      source: row.source,
    });
  }
  const codeByName = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const m of draft.members) {
    const key = fold(m.fullName);
    if (codeByName.has(key)) ambiguous.add(key);
    codeByName.set(key, m.code);
  }

  // ۰۲ — واریز ماهیانه (چند ردیف برای یک عضو/ماه مثل اکسل جمع می‌شود)
  const s2 = open('02', 'H5', 'واریزی');
  const seenMonths = new Set<string>();
  for (let r = 6; s2 && r <= s2.maxRow; r += 1) {
    const row = rowReader(s2, r);
    const name = row.str('C');
    if (!name) {
      if (row.str('H')) row.fail('C', 'نام عضو خالی است.');
      continue;
    }
    // ردیفِ انتخاب‌نشده (بدون ماه و مبلغ) واریز نیست و کسری نمی‌سازد
    if (!row.str('E') && !row.str('F') && !row.str('H')) continue;
    const key = fold(name);
    const code = codeByName.get(key);
    if (!code) row.fail('C', `عضوی با نام «${name}» در شیت ۰۱ نیست.`);
    else if (ambiguous.has(key)) row.fail('C', `نام «${name}» بین چند عضو مشترک است.`);
    const month = JALALI_MONTHS.findIndex((m) => m === fold(row.str('E'))) + 1;
    if (!month) row.fail('E', `ماه نامعتبر است («${row.str('E')}»).`);
    const year = row.int('F', 'سال');
    const amount = row.int('H', 'مبلغ واریزی', 0);
    if (row.ok() && (year < MIN_YEAR || year > MAX_YEAR)) row.fail('F', `سال نامعتبر است («${year}»).`);
    const depositDate = row.date('J', 'تاریخ واریز');
    if (!row.ok() || !code) continue;
    if (amount === 0) {
      row.warn('H', `مبلغ واریز ${name} در ${JALALI_MONTHS[month - 1]} ${year} خالی است؛ تا مبلغ ننویسید واریز حساب نمی‌شود.`);
      continue;
    }
    const monthKey = `${code}-${year}-${month}`;
    if (seenMonths.has(monthKey)) row.warn('C', `برای ${name} در ${JALALI_MONTHS[month - 1]} ${year} بیش از یک ردیف هست؛ مثل اکسل همه با هم جمع می‌شوند. اگر اشتباه است، یکی را پاک کنید.`);
    seenMonths.add(monthKey);
    draft.deposits.push({ code, year, month, amount, depositDate, receiptPath: row.str('L'), source: row.source });
  }

  // ۰۴ — وام‌ها
  const s4 = open('04', 'A4', 'کد وام');
  const loanIds = new Map<string, DraftLoan>();
  for (let r = 5; s4 && r <= s4.maxRow; r += 1) {
    const row = rowReader(s4, r);
    const type = fold(row.str('Q'));
    const isMember = type ? type === 'عضو' : !!row.str('R');
    const borrower = isMember ? row.str('R') : row.str('S');
    if (!row.str('C')) {
      if (borrower) row.warn('C', `اصل وام «${borrower}» خالی است؛ تا مبلغ ننویسید این وام حساب نمی‌شود.`);
      continue;
    }
    // کد ردیف‌های تازه فرمولِ شمارهٔ ردیف است؛ اگر حاصلش در فایل ذخیره نشده باشد، همان قاعده به کار می‌رود
    const id = row.str('A') || `وام-${String(r - 4).padStart(2, '0')}`;
    const name = borrower;
    if (!name) row.fail(isMember ? 'R' : 'S', 'نام وام‌گیرنده خالی است.');
    const memberCode = isMember ? (codeByName.get(fold(name)) ?? null) : null;
    if (isMember && name && !memberCode) row.fail('R', `عضوی با نام «${name}» در شیت ۰۱ نیست.`);
    if (loanIds.has(id)) row.fail('A', `کد ${id} تکراری است.`);
    const principal = row.int('C', 'اصل وام');
    const profit = row.int('D', 'سود وام', 0);
    const installments = row.int('G', 'تعداد اقساط');
    const paidInstallments = row.int('O', 'اقساط قبلی تأییدشده', 0);
    if (row.ok() && principal < 1) row.fail('C', 'اصل وام باید مثبت باشد.');
    if (row.ok() && installments < 1) row.fail('G', 'تعداد اقساط باید مثبت باشد.');
    if (row.ok() && paidInstallments > installments) row.fail('O', 'اقساط قبلی از کل اقساط بیشتر است.');
    const disbursedAt = row.date('E', 'تاریخ وام');
    const closedAt = row.date('N', 'تاریخ تسویه');
    if (!row.ok()) continue;
    if (!disbursedAt) row.warn('E', `${id} تاریخ ندارد؛ سررسید و معوق آن محاسبه نمی‌شود.`);
    const loan: DraftLoan = {
      id,
      borrowerName: name,
      borrowerType: isMember ? 'member' : 'other',
      memberCode,
      principal,
      profit,
      installments,
      disbursedAt,
      paidInstallments,
      notes: row.str('M'),
      planned: fold(row.str('L')).startsWith('برنامه'),
      closedAt,
      source: row.source,
    };
    loanIds.set(id, loan);
    draft.loans.push(loan);
  }

  // ۰۵ — پرداخت اقساط
  const s5 = open('05', 'C4', 'قسط');
  const perInstallment = new Map<string, number>();
  for (let r = 5; s5 && r <= s5.maxRow; r += 1) {
    const row = rowReader(s5, r);
    const loanId = row.str('A');
    if (!loanId && !row.str('E')) continue;
    if (!row.str('E')) {
      row.warn('E', `مبلغ وصول ${loanId} خالی است؛ تا مبلغ ننویسید این ردیف حساب نمی‌شود.`);
      continue;
    }
    const loan = loanIds.get(loanId);
    if (!loan) row.fail('A', `کد وام «${loanId}» در شیت ۰۴ نیست.`);
    const installmentNo = row.int('C', 'شمارهٔ قسط');
    const amount = row.int('E', 'مبلغ وصول');
    if (row.ok() && loan && (installmentNo < 1 || installmentNo > loan.installments)) row.fail('C', `شمارهٔ قسط باید بین ۱ تا ${loan.installments} باشد.`);
    if (row.ok() && amount < 1) row.fail('E', 'مبلغ وصول باید مثبت باشد.');
    const date = row.date('D', 'تاریخ پرداخت');
    if (!row.ok() || !loan) continue;
    const picked = fold(row.str('B').replace(/\s*\(غیرعضو\)\s*$/, ''));
    if (picked && picked !== fold(loan.borrowerName)) row.warn('B', `نام و کد ناسازگارند: ${loanId} به نام «${loan.borrowerName}» است.`);
    if (installmentNo <= loan.paidInstallments) row.warn('C', `قسط ${installmentNo} ${loanId} جزو اقساط قبلی تأییدشده است و دوباره شمرده نمی‌شود.`);
    if (!date) {
      row.warn('D', `تاریخ پرداخت قسط ${installmentNo} ${loanId} خالی است؛ مثل اکسل، تا تاریخ ننویسید این وصول حساب نمی‌شود.`);
      continue;
    }
    const key = `${loanId}#${installmentNo}`;
    const sum = (perInstallment.get(key) ?? 0) + amount;
    perInstallment.set(key, sum);
    const due = installmentAmount(loan as unknown as Loan, installmentNo);
    if (sum > due) row.warn('E', `جمع وصول قسط ${installmentNo} ${loanId} از مبلغ قسط (${money(due)}) بیشتر است.`);
    draft.receipts.push({ loanId, installmentNo, date, amount, trackingNumber: row.str('F') || null, notes: row.str('G'), source: row.source });
  }

  // ۰۸ — هزینه‌ها
  const s8 = open('08', 'C4', 'مبلغ');
  for (let r = 5; s8 && r <= s8.maxRow; r += 1) {
    const row = rowReader(s8, r);
    if (!row.str('B') && !row.str('C')) continue;
    const amount = row.int('C', 'مبلغ هزینه', 0);
    const date = row.date('D', 'تاریخ هزینه');
    if (!row.ok()) continue;
    if (amount < 1) {
      row.warn('C', `مبلغ هزینهٔ «${row.str('B')}» خالی است؛ حساب نمی‌شود.`);
      continue;
    }
    if (!date) row.warn('D', 'هزینه تاریخ ندارد؛ از نقد حساب کم نمی‌شود.');
    draft.expenses.push({ title: row.str('B') || 'هزینه', amount, date, notes: row.str('E'), source: row.source });
  }

  // ۰۹ — ماندهٔ اعلامی بانک
  const s9 = open('09', 'A3', 'بانک');
  if (s9) {
    const row = rowReader(s9, 3);
    const amount = row.int('C', 'ماندهٔ بانک', null, true);
    const date = row.date('E', 'تاریخ ماندهٔ بانک');
    if (row.ok() && date) draft.bank = { amount, date };
    else if (row.ok()) row.fail('E', 'تاریخ ماندهٔ بانک خالی است.');
    const [cash, receivables, assets, profitPerShare] = ['B5', 'F7', 'F5', 'B9'].map((c) => Number(text(s9.cells.get(c)) || NaN));
    if ([cash, receivables, assets, profitPerShare].every(Number.isFinite)) draft.totals = { cash, receivables, assets, profitPerShare: Math.round(profitPerShare) };
  }

  // ۱۰ — تقویم نرخ
  const s10 = open('10', 'D6', 'مبلغ');
  let previousRate: number | null = null;
  for (let r = 7; s10 && r <= s10.maxRow; r += 1) {
    const row = rowReader(s10, r);
    const month = JALALI_MONTHS.findIndex((m) => m === fold(row.str('C'))) + 1;
    if (!month || !row.str('D')) continue;
    const year = row.int('B', 'سال');
    const rate = row.int('D', 'نرخ');
    if (!row.ok()) continue;
    if (year === ERA_START.year && month === ERA_START.month) draft.firstRate = rate;
    else if (rate !== previousRate) draft.rateChanges.push({ year, month, rate });
    previousRate = rate;
  }
  return draft;
}

export interface ImportPlan {
  diffs: ImportDiff[];
  issues: ImportIssue[];
  /** دادهٔ تازه با بخش‌های انتخاب‌شده — تا تأیید کاربر جایی ذخیره نمی‌شود */
  next: AppData;
}

/** شناسهٔ بی‌تکرار؛ دو ردیف مشابه نباید یک شناسه بگیرند */
function freeId(base: string, rows: readonly { id: string }[]): string {
  let id = base;
  for (let n = 2; rows.some((r) => r.id === id); n += 1) id = `${base}-${n}`;
  return id;
}

/**
 * مقایسهٔ فایل با دادهٔ فعلی. exact = اکسل مرجع است: واریزِ تأییدشده، وصول و هزینه‌ای که در اکسل نیست از برنامه برداشته می‌شود
 * (اعضا، وام‌ها و واریزهای «در انتظار تأیید» هرگز حذف نمی‌شوند).
 */
export function planImport(current: AppData, draft: FundDraft, today: ISODate, enabled: ReadonlySet<ImportSection>, exact = false): ImportPlan {
  const diffs: ImportDiff[] = [];
  const issues = [...draft.issues];
  const on = (s: ImportSection) => enabled.has(s);
  const fate = exact ? 'در اکسل نیست؛ از برنامه حذف می‌شود.' : 'در اکسل نیست؛ در برنامه می‌ماند.';
  const settings = { ...current.settings };

  // اعضا
  const memberByCode = new Map(current.members.map((m) => [m.code.toUpperCase(), m]));
  let members = [...current.members];
  for (const d of draft.members) {
    const old = memberByCode.get(d.code);
    const title = `${d.code} — ${d.fullName}`;
    if (!old) {
      diffs.push({ section: 'members', kind: 'add', title, details: [`${d.shares} سهم`] });
      if (on('members')) {
        members.push({
          id: d.code,
          code: d.code,
          username: d.code,
          fullName: d.fullName,
          fatherName: '',
          shares: d.shares,
          phone: d.phone,
          nationalId: d.nationalId,
          ...(d.accountNumber ? { accountNumber: d.accountNumber } : {}),
          ...(d.cardNumber ? { cardNumber: d.cardNumber } : {}),
          ...(d.sheba ? { sheba: d.sheba } : {}),
          joinedAt: null,
          baseUntilAban: defaultMemberBase(d.code, d.shares, settings.basePerShareUntilAban1405),
          status: 'active',
          closedAt: null,
          profileCompletedAt: null,
        });
      }
      continue;
    }
    const patch: Partial<Member> = {};
    const details: string[] = [];
    if (fold(old.fullName) !== fold(d.fullName)) {
      patch.fullName = d.fullName;
      details.push(`نام: «${old.fullName}» ← «${d.fullName}»`);
    }
    if (old.shares !== d.shares) {
      patch.shares = d.shares;
      details.push(`سهم: ${old.shares} ← ${d.shares}`);
    }
    // شیت ۰۳: پایه = سهم × مبلغ پایه (عضو تازه: صفر)
    const base = defaultMemberBase(d.code, d.shares, settings.basePerShareUntilAban1405);
    if (memberBase(settings, old) !== base) {
      patch.baseUntilAban = base;
      details.push(`ماندهٔ پایه: ${money(memberBase(settings, old))} ← ${money(base)}`);
    }
    // فیلدهای محرمانه فقط با نامشان گزارش می‌شوند، نه مقدار
    for (const [key, label] of [['phone', 'تلفن'], ['nationalId', 'کد ملی'], ['accountNumber', 'شماره حساب'], ['cardNumber', 'شماره کارت'], ['sheba', 'شبا']] as const) {
      if (d[key] && d[key] !== (old[key] ?? '')) {
        patch[key] = d[key];
        details.push(`${label} ${old[key] ? 'عوض می‌شود' : 'اضافه می‌شود'}`);
      }
    }
    diffs.push({ section: 'members', kind: details.length ? 'change' : 'same', title, details });
    if (on('members') && details.length) members = members.map((m) => (m.id === old.id ? { ...m, ...patch } : m));
  }
  const draftCodes = new Set(draft.members.map((m) => m.code));
  for (const m of current.members) if (draft.members.length > 0 && !draftCodes.has(m.code.toUpperCase())) diffs.push({ section: 'members', kind: 'app-only', title: `${m.code} — ${m.fullName}`, details: ['در اکسل نیست؛ در برنامه می‌ماند.'] });
  const idByCode = new Map(members.map((m) => [m.code.toUpperCase(), m]));

  // واریزها
  let payments = [...current.payments];
  const matchedPayments = new Set<string>();
  const groups = new Map<string, DraftDeposit[]>();
  for (const d of draft.deposits) {
    const key = `${d.code}-${d.year}-${d.month}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  for (const group of groups.values()) {
    const first = group[0];
    const member = idByCode.get(first.code);
    const title = `${first.code} · ${JALALI_MONTHS[first.month - 1]} ${first.year}`;
    if (!member) {
      issues.push({ level: 'error', where: `${first.source.sheet} · ردیف ${first.source.row}`, text: `عضو ${first.code} در برنامه نیست؛ اول بخش «اعضا» را هم انتخاب کنید.` });
      continue;
    }
    const olds = current.payments.filter((p) => p.memberId === member.id && p.year === first.year && p.month === first.month && p.review !== 'rejected');
    olds.forEach((p) => matchedPayments.add(p.id));
    if (olds.length > group.length && !exact) {
      const sum = olds.reduce((s, p) => s + p.amount, 0);
      const fileSum = group.reduce((s, d) => s + d.amount, 0);
      issues.push({ level: 'warning', where: title, text: `در برنامه ${olds.length} ردیف با جمع ${money(sum)} هست و در اکسل ${group.length} ردیف با جمع ${money(fileSum)}؛ دست نخورد و باید دستی بررسی شود.` });
      continue;
    }
    // هر ردیف اکسل اول به ردیفِ کاملاً یکسانِ برنامه می‌رسد، بعد به ردیف‌های مانده
    const free = [...olds];
    const pairs = new Map<DraftDeposit, Payment>();
    const take = (d: DraftDeposit, i: number) => {
      if (i >= 0 && !pairs.has(d)) pairs.set(d, free.splice(i, 1)[0]);
    };
    for (const d of group) take(d, free.findIndex((p) => p.amount === d.amount && p.depositDate === d.depositDate));
    for (const d of group) if (!pairs.has(d)) take(d, free.length > 0 ? 0 : -1);
    if (free.length > 0 && on('deposits')) {
      const extra = new Set(free.map((p) => p.id));
      payments = payments.filter((p) => !extra.has(p.id));
    }
    for (const d of group) {
      const old = pairs.get(d);
      if (!old) {
        diffs.push({ section: 'deposits', kind: 'add', title, details: [money(d.amount), `تاریخ: ${shortDate(d.depositDate)}`] });
        if (on('deposits')) {
          payments.push({
            id: freeId(`xl-dep-${member.id}-${d.year}-${d.month}`, payments),
            memberId: member.id,
            year: d.year,
            month: d.month,
            amount: d.amount,
            depositDate: d.depositDate,
            method: null,
            trackingNumber: null,
            receiptImage: null,
            notes: d.receiptPath ? `مسیر فیش: ${d.receiptPath}` : '',
            review: 'confirmed',
            reviewedAt: today,
            source: d.source,
          });
        }
        continue;
      }
      const details: string[] = [];
      if (old.amount !== d.amount) details.push(`مبلغ: ${money(old.amount)} ← ${money(d.amount)}`);
      if (d.depositDate && old.depositDate !== d.depositDate) details.push(`تاریخ: ${shortDate(old.depositDate)} ← ${shortDate(d.depositDate)}`);
      if (free.length > 0 && d === first) details.push(`${olds.length} ردیف برنامه ${group.length > 1 ? `${group.length} ردیف` : 'یکی'} می‌شود`);
      if (old.review === 'pending') details.push('وضعیت: در انتظار تأیید ← تأییدشده (در اکسل ثبت شده)');
      diffs.push({ section: 'deposits', kind: details.length ? 'change' : 'same', title, details });
      if (on('deposits') && details.length) {
        payments = payments.map((p) => (p.id === old.id ? { ...p, amount: d.amount, depositDate: d.depositDate ?? p.depositDate, ...(p.review === 'confirmed' ? {} : { review: 'confirmed' as const, reviewedAt: today }), source: d.source } : p));
      }
    }
  }
  for (const p of current.payments) {
    if (draft.deposits.length === 0 || matchedPayments.has(p.id) || p.review === 'rejected') continue;
    const title = `${p.memberId} · ${JALALI_MONTHS[p.month - 1]} ${p.year}`;
    if (p.review === 'pending') {
      diffs.push({ section: 'deposits', kind: 'app-only', title, details: [`${money(p.amount)} — در انتظار تأیید شماست؛ دست نمی‌خورد.`] });
      continue;
    }
    diffs.push({ section: 'deposits', kind: exact ? 'remove' : 'app-only', title, details: [`${money(p.amount)} — ${fate}`] });
    if (exact && on('deposits')) payments = payments.filter((x) => x.id !== p.id);
  }

  // وام‌ها — شمار اقساط قبلی با مقدار دستی ذخیره‌شده مقایسه می‌شود، نه شمار به‌روزشده با وصول‌ها
  let loans: Loan[] = current.loans.map((l) => ({ ...l, paidInstallments: confirmedPreviousCount(l) }));
  for (const d of draft.loans) {
    const old = loans.find((l) => l.id === d.id);
    const title = `${d.id} — ${d.borrowerName}`;
    const { memberCode, closedAt, planned, ...fields } = d;
    const memberUsername = memberCode ? (idByCode.get(memberCode)?.username ?? memberCode) : null;
    const future = !!d.disbursedAt && d.disbursedAt > today;
    if (future && !planned) issues.push({ level: 'warning', where: d.id, text: `تاریخ این وام (${shortDate(d.disbursedAt)}) هنوز نرسیده؛ مثل خود اکسل، پرداخت‌شده حساب می‌شود و اصل آن از نقد کم است.` });
    if (!old) {
      diffs.push({ section: 'loans', kind: 'add', title, details: [`اصل ${money(d.principal)}`, `سود ${money(d.profit)}`, `${d.installments} قسط، ${d.paidInstallments} قسط قبلی`, shortDate(d.disbursedAt)] });
      if (on('loans')) loans.push({ ...fields, memberUsername, ...(closedAt ? { closedAt } : {}), disbursement: planned ? 'planned' : 'paid' });
      continue;
    }
    const details: string[] = [];
    const cmp = (label: string, a: string | number | null, b: string | number | null) => {
      if (a !== b) details.push(`${label}: ${a ?? '—'} ← ${b ?? '—'}`);
    };
    if (fold(old.borrowerName) !== fold(d.borrowerName)) cmp('نام', old.borrowerName, d.borrowerName);
    cmp('اصل', old.principal, d.principal);
    cmp('سود', old.profit, d.profit);
    cmp('تعداد اقساط', old.installments, d.installments);
    cmp('اقساط قبلی تأییدشده', old.paidInstallments, d.paidInstallments);
    if (d.notes && fold(old.notes) !== fold(d.notes)) details.push('توضیحات عوض می‌شود');
    if (d.disbursedAt) cmp('تاریخ', shortDate(old.disbursedAt), shortDate(d.disbursedAt));
    cmp('عضو', old.memberUsername, memberUsername);
    if (closedAt) cmp('تاریخ تسویه', shortDate(old.closedAt ?? null), shortDate(closedAt));
    if (isLoanPlanned(old) !== planned) cmp('وضعیت', isLoanPlanned(old) ? 'برنامه‌ریزی‌شده' : 'پرداخت‌شده', planned ? 'برنامه‌ریزی‌شده' : 'پرداخت‌شده');
    diffs.push({ section: 'loans', kind: details.length ? 'change' : 'same', title, details });
    if (on('loans') && details.length) {
      loans = loans.map((l) =>
        l.id === d.id
          ? {
              ...l,
              ...fields,
              disbursedAt: d.disbursedAt ?? l.disbursedAt,
              notes: d.notes || l.notes,
              memberUsername,
              ...(closedAt ? { closedAt } : {}),
              disbursement: planned ? ('planned' as const) : ('paid' as const),
            }
          : l,
      );
    }
  }
  const draftLoanIds = new Set(draft.loans.map((l) => l.id));
  for (const l of current.loans) if (draft.loans.length > 0 && !draftLoanIds.has(l.id)) diffs.push({ section: 'loans', kind: 'app-only', title: `${l.id} — ${l.borrowerName}`, details: ['در اکسل نیست؛ در برنامه می‌ماند.'] });

  // وصول اقساط
  let receipts = [...current.installmentReceipts];
  const matchedReceipts = new Set<string>();
  const knownReceipts = draft.receipts.filter((d) => {
    if (loans.some((l) => l.id === d.loanId)) return true;
    issues.push({ level: 'error', where: `${d.source.sheet} · ردیف ${d.source.row}`, text: `${d.loanId} در برنامه نیست؛ اول بخش «وام‌ها» را هم انتخاب کنید.` });
    return false;
  });
  // سه دور: ردیف کاملاً یکسان، بعد ردیف بی‌شمارهٔ برنامه، بعد ردیفی که قبلاً از اکسل آمده و حالا در اکسل اصلاح شده است
  const receiptPairs = new Map<DraftReceipt, InstallmentReceipt>();
  const rounds: ((r: InstallmentReceipt, d: DraftReceipt) => boolean)[] = [
    (r, d) => r.installmentNo === d.installmentNo && r.amount === d.amount && r.date === d.date,
    (r, d) => !r.installmentNo && r.amount === d.amount && r.date === d.date,
    (r, d) => r.id.startsWith('xl-rc-') && r.installmentNo === d.installmentNo,
  ];
  for (const same of rounds) {
    for (const d of knownReceipts) {
      const old = receiptPairs.has(d) ? undefined : current.installmentReceipts.find((r) => r.loanId === d.loanId && !matchedReceipts.has(r.id) && same(r, d));
      if (!old) continue;
      matchedReceipts.add(old.id);
      receiptPairs.set(d, old);
    }
  }
  for (const d of knownReceipts) {
    const title = `${d.loanId} · قسط ${d.installmentNo}`;
    const old = receiptPairs.get(d);
    if (!old) {
      diffs.push({ section: 'receipts', kind: 'add', title, details: [money(d.amount), `تاریخ: ${shortDate(d.date)}`] });
      if (on('receipts')) receipts.push({ ...d, id: freeId(`xl-rc-${d.loanId}-${d.installmentNo}-${d.source.row}`, receipts) });
      continue;
    }
    const details: string[] = [];
    if (!old.installmentNo) details.push(`شمارهٔ قسط: — ← ${d.installmentNo}`);
    if (old.amount !== d.amount) details.push(`مبلغ: ${money(old.amount)} ← ${money(d.amount)}`);
    if (old.date !== d.date) details.push(`تاریخ: ${shortDate(old.date)} ← ${shortDate(d.date)}`);
    if (d.trackingNumber && old.trackingNumber !== d.trackingNumber) details.push(`شمارهٔ رسید: ${old.trackingNumber ?? '—'} ← ${d.trackingNumber}`);
    diffs.push({ section: 'receipts', kind: details.length ? 'change' : 'same', title, details });
    if (on('receipts') && details.length) {
      receipts = receipts.map((r) =>
        r.id === old.id
          ? { ...r, installmentNo: d.installmentNo, amount: d.amount, date: d.date, trackingNumber: d.trackingNumber ?? r.trackingNumber, notes: d.notes || r.notes, source: d.source }
          : r,
      );
    }
  }
  for (const r of current.installmentReceipts) {
    if (draft.receipts.length === 0 || matchedReceipts.has(r.id)) continue;
    diffs.push({ section: 'receipts', kind: exact ? 'remove' : 'app-only', title: `${r.loanId}${r.installmentNo ? ` · قسط ${r.installmentNo}` : ''}`, details: [`${money(r.amount)} · ${shortDate(r.date)} — ${exact ? fate : 'در اکسل نیست؛ در برنامه می‌ماند و طلب را کم می‌کند.'}`] });
    if (exact && on('receipts')) receipts = receipts.filter((x) => x.id !== r.id);
  }
  // تغییر یک بخش بدون دیگری قسط‌ها را دوباره یا کم می‌شمارد
  if (on('loans') !== on('receipts') && diffs.some((d) => (d.section === 'loans' || d.section === 'receipts') && (d.kind === 'add' || d.kind === 'change'))) {
    issues.push({ level: 'warning', where: 'انتخاب بخش‌ها', text: '«وام‌ها» و «پرداخت اقساط» به هم وابسته‌اند؛ بهتر است هر دو با هم انتخاب شوند تا قسطی دوباره یا کم شمرده نشود.' });
  }

  // هزینه‌ها
  let expenses = [...current.expenses];
  const matchedExpenses = new Set<string>();
  const expensePairs = new Map<DraftExpense, Expense>();
  // اول ردیف کاملاً یکسان، بعد هزینه‌ای که قبلاً از همین ردیف اکسل آمده و حالا اصلاح شده است
  const expenseRounds: ((e: Expense, d: DraftExpense) => boolean)[] = [
    (e, d) => e.amount === d.amount && e.date === d.date && fold(e.title) === fold(d.title),
    (e, d) => e.id.startsWith('xl-exp-') && e.source?.row === d.source.row,
  ];
  for (const same of expenseRounds) {
    for (const d of draft.expenses) {
      const old = expensePairs.has(d) ? undefined : current.expenses.find((e) => !matchedExpenses.has(e.id) && same(e, d));
      if (!old) continue;
      matchedExpenses.add(old.id);
      expensePairs.set(d, old);
    }
  }
  for (const d of draft.expenses) {
    const old = expensePairs.get(d);
    if (!old) {
      diffs.push({ section: 'expenses', kind: 'add', title: d.title, details: [money(d.amount), `تاریخ: ${shortDate(d.date)}`] });
      if (on('expenses')) expenses.push({ ...d, id: freeId(`xl-exp-${d.source.row}-${d.amount}`, expenses), category: '', trackingNumber: null, receiptImage: null });
      continue;
    }
    const details: string[] = [];
    if (fold(old.title) !== fold(d.title)) details.push(`بابت: «${old.title}» ← «${d.title}»`);
    if (old.amount !== d.amount) details.push(`مبلغ: ${money(old.amount)} ← ${money(d.amount)}`);
    if (d.date && old.date !== d.date) details.push(`تاریخ: ${shortDate(old.date)} ← ${shortDate(d.date)}`);
    diffs.push({ section: 'expenses', kind: details.length ? 'change' : 'same', title: d.title, details });
    if (on('expenses') && details.length) expenses = expenses.map((e) => (e.id === old.id ? { ...e, title: d.title, amount: d.amount, date: d.date ?? e.date, notes: d.notes || e.notes, source: d.source } : e));
  }
  // شیت ۰۸ هنوز خالی هم باشد، فهرست هزینه‌های برنامه نشان داده می‌شود (خالی بودن شیت یعنی هزینه‌ای ثبت نشده)
  for (const e of current.expenses) {
    if (matchedExpenses.has(e.id) || !draft.sheets.includes('08')) continue;
    diffs.push({ section: 'expenses', kind: exact ? 'remove' : 'app-only', title: e.title, details: [`${money(e.amount)} · ${shortDate(e.date)} — ${fate}`] });
    if (exact && on('expenses')) expenses = expenses.filter((x) => x.id !== e.id);
  }

  // بانک و نرخ
  if (draft.bank) {
    const details: string[] = [];
    if (settings.announcedAccountBalance !== draft.bank.amount) details.push(`مانده: ${money(settings.announcedAccountBalance)} ← ${money(draft.bank.amount)}`);
    if ((settings.bankBaseDate ?? null) !== draft.bank.date) details.push(`تاریخ مبنا: ${shortDate(settings.bankBaseDate ?? null)} ← ${shortDate(draft.bank.date)}`);
    diffs.push({ section: 'bank', kind: details.length ? 'change' : 'same', title: 'ماندهٔ اعلامی بانک', details });
    if (on('bank') && details.length) {
      settings.announcedAccountBalance = draft.bank.amount;
      settings.bankBaseDate = draft.bank.date;
      settings.bankReconciled = false; // تطبیق با صورت‌حساب کار حسابدار است، نه درون‌ریزی
    }
  }
  if (draft.firstRate !== null) {
    const label = (list: MonthlyRateChange[]) => list.map((c) => `${JALALI_MONTHS[c.month - 1]} ${c.year}: ${money(c.rate)}`).join('، ') || 'بدون تغییر بعدی';
    const details: string[] = [];
    if (settings.monthlyRatePerShare !== draft.firstRate) details.push(`نرخ آغازین: ${money(settings.monthlyRatePerShare)} ← ${money(draft.firstRate)}`);
    if (label(settings.monthlyRateChanges ?? []) !== label(draft.rateChanges)) details.push(`${label(settings.monthlyRateChanges ?? [])} ← ${label(draft.rateChanges)}`);
    diffs.push({ section: 'rates', kind: details.length ? 'change' : 'same', title: 'نرخ مقرر هر سهم', details });
    if (on('rates') && details.length) {
      settings.monthlyRatePerShare = draft.firstRate;
      settings.monthlyRateChanges = draft.rateChanges;
    }
  }

  return { diffs, issues, next: { ...current, settings, members, payments, loans, installmentReceipts: receipts, expenses } };
}

const EXPORT_LAST_YEAR = 1410;
const RESERVED_UNTIL = 25;

/** کدهای رزرو تا N025 که هنوز عضوی ندارند (ظرفیت؛ عضو نیستند و سهمی ندارند) */
export function reservedMemberCodes(members: Member[]): string[] {
  const used = new Set(members.map((m) => m.code.trim().toUpperCase()));
  return Array.from({ length: RESERVED_UNTIL }, (_, i) => `N${String(i + 1).padStart(3, '0')}`).filter((c) => !used.has(c));
}

/** خروجی با نام و جای ستون‌های همان ۱۱ شیت + شیت جدای «۱۲-معوق‌ها» (درون‌ریزی آن را نمی‌خواند)؛ مقدارها محاسبه‌شده‌اند (بدون فرمول) و دوباره قابل درون‌ریزی‌اند */
export function buildFundWorkbook(source: AppData, today: ISODate): XlsxOutSheet[] {
  const data = withReceiptPaidCounts(withStoredPaidCounts(source));
  const j = isoToJalali(today);
  const pos = fundPosition(data, today);
  const shareMonth = defaultShareMonth(data, today);
  const report = loanReport(data, j.jy, j.jm, today);
  const members = [...data.members].filter((m) => m.status === 'active').sort((a, b) => a.code.localeCompare(b.code));
  const reserved = reservedMemberCodes(data.members);
  const title = (t: string) => [`${data.settings.fundName} | ${t}`];
  const nameOf = new Map(data.members.map((m) => [m.id, m]));
  const paymentsOf = data.payments.filter((p) => p.review === 'confirmed').sort((a, b) => a.year - b.year || a.month - b.month || a.memberId.localeCompare(b.memberId));
  const surplus = (p: Payment, m: Member) => Math.max(0, p.amount - dueOfMember(data.settings, m, p.year, p.month));
  const sumBy = (id: string, f: (p: Payment) => boolean) => paymentsOf.filter((p) => p.memberId === id && f(p)).reduce((s, p) => s + p.amount, 0);

  const s1: XlsxOutSheet = {
    name: '01-اعضا',
    headerRows: [3],
    rows: [
      title('اعضا و تعداد سهم'),
      ['اعضای ثبت‌شده', members.length, 'مجموع سهم‌ها', pos.totalShares, 'ظرفیت رزرو', reserved.length],
      ['ردیف', 'کد عضو', 'نام عضو', 'تعداد سهم', 'شماره تماس', 'کد ملی', 'شماره حساب', 'شماره کارت', 'شماره شبا'],
      ...members.map((m, i) => [i + 1, m.code, m.fullName, m.shares, m.phone, m.nationalId, m.accountNumber ?? '', m.cardNumber ?? '', m.sheba ?? '']),
      ...reserved.map((c, i) => [members.length + i + 1, c]),
    ],
  };
  const s2: XlsxOutSheet = {
    name: '02-واریز ماهیانه',
    headerRows: [5],
    rows: [
      title('واریز ماهیانه اعضا'),
      ['ماه گزارش', null, JALALI_MONTHS[j.jm - 1], 'مقرر برنامه‌ای ماه', pos.totalShares * rateOf(data.settings, j.jy, j.jm), 'نرخ هر سهم در ماه گزارش (ریال)', null, rateOf(data.settings, j.jy, j.jm)],
      ['سال گزارش', null, j.jy, 'واریزی ماه', paymentsOf.filter((p) => p.year === j.jy && p.month === j.jm).reduce((s, p) => s + p.amount, 0)],
      [],
      ['ردیف', 'کد عضو', 'نام عضو', 'تعداد سهم', 'ماه مربوط', 'سال مربوط', 'مبلغ مقرر (ریال)', 'واریزی اعلامی (ریال)', 'کسری همان ماه (ریال)', 'تاریخ واقعی واریز (شمسی)', 'تطبیق بانک', 'مسیر / لینک عکس فیش', 'وضعیت پرداخت', 'مازاد همان ماه'],
      ...paymentsOf.flatMap((p, i) => {
        const m = nameOf.get(p.memberId);
        if (!m) return [];
        const shortage = recordedShortage(data.settings, data.payments, m, p.year, p.month);
        const extra = surplus(p, m);
        return [[i + 1, m.code, m.fullName, m.shares, JALALI_MONTHS[p.month - 1], p.year, dueOfMember(data.settings, m, p.year, p.month), p.amount, shortage, p.depositDate ? shortDate(p.depositDate) : null, p.bankMatched ? 'تطبیق‌شده' : 'اعلامی', p.receiptImage ? 'عکس در پشتیبان برنامه' : null, extra > 0 ? 'مازاد' : shortage > 0 ? 'کسری' : 'تکمیل', extra]];
      }),
    ],
  };
  const depositRow = (m: Member): XlsxValue[] => {
    const mine = paymentsOf.filter((p) => p.memberId === m.id);
    const short = (list: Payment[]) => [...new Set(list.map((p) => `${p.year}-${p.month}`))].reduce((s, k) => s + recordedShortage(data.settings, data.payments, m, Number(k.split('-')[0]), Number(k.split('-')[1])), 0);
    const inYear = mine.filter((p) => p.year === j.jy);
    const totalDeposit = memberTotalDeposits(data, m);
    return [m.code, m.fullName, m.shares, Math.round(totalDeposit / m.shares), totalDeposit, short(mine), mine.reduce((s, p) => s + surplus(p, m), 0), short(mine) > 0 ? 'کسری' : 'تکمیل', sumBy(m.id, (p) => p.year === j.jy), short(inYear), inYear.reduce((s, p) => s + surplus(p, m), 0)];
  };
  const s3: XlsxOutSheet = {
    name: '03-گزارش واریز اعضا',
    headerRows: [4],
    rows: [
      title('گزارش واریز اعضا'),
      ['جمع واریزی', pos.totalDeposits, null, null, null, null, 'تعداد سهم', pos.totalShares],
      ['سال گزارش', j.jy, 'واریزی ماه منتخب', paymentsOf.filter((p) => p.year === j.jy && p.month === j.jm).reduce((s, p) => s + p.amount, 0), 'واریزی سال', paymentsOf.filter((p) => p.year === j.jy).reduce((s, p) => s + p.amount, 0), 'ماه گزارش', JALALI_MONTHS[j.jm - 1]],
      ['کد عضو', 'نام عضو', 'تعداد سهم', 'واریزی هر سهم (ریال)', 'جمع واریزی عضو (ریال)', 'جمع کسری (ریال)', 'جمع مازاد (ریال)', 'وضعیت', 'واریزی سال انتخابی (ریال)', 'کسری سال انتخابی (ریال)', 'مازاد سال انتخابی (ریال)'],
      ...members.map(depositRow),
    ],
  };
  const loanRow = (l: Loan): XlsxValue[] => {
    const states = installmentStates(l, data.installmentReceipts);
    const paid = states.filter((s) => s.remaining <= 0).length;
    const remaining = states.reduce((s, x) => s + x.remaining, 0);
    const previous = confirmedPreviousCount(l);
    return [
      l.id, l.borrowerName, l.principal, l.profit, l.disbursedAt ? shortDate(l.disbursedAt) : null, l.principal > 0 ? l.profit / l.principal : 0, l.installments, paid, l.installments - paid, remaining, loanInstallment(l),
      isLoanPlanned(l) ? 'برنامه‌ریزی‌شده (پرداخت‌نشده)' : remaining <= 0 || l.status === 'settled' ? 'تسویه‌شده' : l.status === 'cancelled' ? 'فسخ‌شده' : 'جاری',
      l.notes, l.closedAt ? shortDate(l.closedAt) : null, previous, previous * loanInstallment(l), l.borrowerType === 'member' ? 'عضو' : 'خارج از عضو', l.borrowerType === 'member' ? l.borrowerName : null, l.borrowerType === 'member' ? null : l.borrowerName,
    ];
  };
  const s4: XlsxOutSheet = {
    name: '04-وام‌ها',
    headerRows: [4],
    rows: [
      title('ثبت وام‌ها'),
      ['کل اصل وام‌ها', report.principalTotal, 'کل سود', report.contractsTotal - report.principalTotal, 'اصل + سود', report.contractsTotal, 'ماندهٔ اقساط', pos.receivables, 'معوق تا امروز', report.overdueTotal],
      ['وام‌های برنامه‌ریزی‌شده در جمع‌های بالا نیستند.'],
      ['کد وام', 'نام وام‌گیرنده', 'اصل وام (ریال)', 'سود وام (ریال)', 'تاریخ پرداخت وام (شمسی)', 'درصد سود', 'کل اقساط', 'اقساط پرداخت‌شده', 'اقساط باقی‌مانده', 'مبلغ اقساط باقی‌مانده (ریال)', 'مبلغ هر قسط (ریال)', 'تسویه‌شده / جاری', 'توضیحات', 'تاریخ واقعی تسویه', 'اقساط قبلی تأییدشده', 'ارزش قراردادی اقساط قبلی', 'نوع وام‌گیرنده', 'نام عضو', 'نام غیرعضو'],
      ...data.loans.map(loanRow),
    ],
  };
  const s5: XlsxOutSheet = {
    name: '05-پرداخت اقساط',
    headerRows: [4],
    rows: [
      title('ثبت پرداخت اقساط'),
      ['جمع وصول ثبت‌شده (ریال)', null, data.installmentReceipts.reduce((s, r) => s + r.amount, 0), null, 'تعداد ردیف پرداخت', data.installmentReceipts.length],
      [],
      ['کد وام', 'نام وام‌گیرنده', 'شمارهٔ قسط', 'تاریخ واقعی پرداخت (شمسی)', 'مبلغ وصول‌شده (ریال)', 'شماره/شناسهٔ رسید (در صورت وجود)', 'توضیحات', 'عکس فیش'],
      ...data.installmentReceipts.map((r): XlsxValue[] => [r.loanId, data.loans.find((l) => l.id === r.loanId)?.borrowerName ?? '', r.installmentNo ?? null, r.date ? shortDate(r.date) : null, r.amount, r.trackingNumber, r.notes, r.receiptImage ? 'در پشتیبان برنامه' : null]),
    ],
  };
  const s6: XlsxOutSheet = {
    name: '06-گزارش وام‌ها',
    headerRows: [5],
    rows: [
      title('گزارش وام‌ها'),
      ['تاریخ گزارش', shortDate(today), 'ماندهٔ اقساط', pos.receivables, 'معوق امروز', report.overdueTotal],
      ['معوق = ماندهٔ همان قسط، از فردای سررسید'],
      [],
      ['کد وام', 'شمارهٔ قسط', 'سررسید', 'مبلغ قسط (ریال)', 'وضعیت', 'وصول (ریال)', 'مانده (ریال)', 'معوق (ریال)'],
      ...report.rows.flatMap(({ loan, schedule }) => {
        const overdue = new Set(schedule.overdueRows.map((o) => o.n));
        return installmentStates(loan, data.installmentReceipts).map((s): XlsxValue[] => [
          loan.id, s.n, s.due ? `${s.due.jy}/${String(s.due.jm).padStart(2, '0')}/${String(s.due.jd).padStart(2, '0')}` : null, s.amount,
          s.previous ? 'قبلی' : s.remaining <= 0 ? 'پرداخت‌شده' : overdue.has(s.n) ? 'معوق' : s.received > 0 ? 'پرداخت جزئی' : 'آینده',
          s.received, s.remaining, overdue.has(s.n) ? s.remaining : 0,
        ]);
      }),
    ],
  };
  const s7: XlsxOutSheet = {
    name: '07-پرونده عضو',
    headerRows: [3],
    rows: [
      title('پروندهٔ اعضا'),
      ['سهم سود عضو = کل سود قراردادی وام‌ها × سهم عضو ÷ کل سهم‌ها؛ سود نقدیِ قابل برداشت نیست.'],
      ['کد عضو', 'نام عضو', 'تعداد سهم', 'کل واریزی‌های ثبت‌شدهٔ عضو، بدون محدودیت تاریخ', 'سهم سود قراردادی', 'ارزش سهم (واریزی + سود)', 'ماندهٔ بدهی وام‌ها', 'معوق'],
      ...members.map((m): XlsxValue[] => {
        const total = memberTotalDeposits(data, m);
        const profit = profitOfShares(contractualProfitOf(data), pos.totalShares, m.shares);
        const mine = report.rows.filter((r) => r.loan.memberUsername === m.username);
        return [m.code, m.fullName, m.shares, total, profit, total + profit, mine.reduce((s, r) => s + r.schedule.remainingTotal, 0), mine.reduce((s, r) => s + r.schedule.overdueAmount, 0)];
      }),
    ],
  };
  const s8: XlsxOutSheet = {
    name: '08-هزینه‌ها',
    headerRows: [4],
    rows: [
      title('ثبت هزینه‌ها'),
      ['جمع هزینه‌های ثبت‌شده', data.expenses.reduce((s, e) => s + e.amount, 0), 'هزینهٔ پس از تاریخ مبنا', pos.expensesAfterBase],
      [],
      ['ردیف', 'بابت', 'مبلغ هزینه (ریال)', 'تاریخ واقعی (شمسی)', 'توضیحات'],
      ...data.expenses.map((e, i): XlsxValue[] => [i + 1, e.title, e.amount, e.date ? shortDate(e.date) : null, e.notes]),
    ],
  };
  const s9: XlsxOutSheet = {
    name: '09-موجودی حساب',
    rows: [
      title('موجودی و سهم‌ها'),
      ['دارایی صندوق = وجه نقد + طلب اقساط؛ طلب هنوز وجه نقد نیست.'],
      ['ماندهٔ اعلامی بانک (ریال)', null, pos.bankBase, 'تاریخ ماندهٔ بانک', pos.bankBaseDate ? shortDate(pos.bankBaseDate) : null, null, 'تعداد سهم', pos.totalShares],
      [],
      ['موجودی داخل حساب صندوق', pos.cash, 'هزینه‌های پس از تاریخ مبنا', pos.expensesAfterBase, 'موجودی کل صندوق (نقد + طلب اقساط)', pos.assets, 'تعداد اعضای صندوق', pos.activeMembers],
      [],
      ['کل اصل وام‌های پرداخت‌شده', report.principalTotal, 'کل سود قراردادی وام‌ها', report.contractsTotal - report.principalTotal, 'ماندهٔ اقساط نزد وام‌گیرندگان', pos.receivables, 'تعداد وام‌های پرداختی', report.rows.length],
      [],
      ['سود محاسباتی هر سهم', pos.profitPerShare, `مبلغ مقرر هر سهم تا ${JALALI_MONTHS[shareMonth.m - 1]} ${shareMonth.y}`, scheduledPerShareThrough(data.settings, shareMonth.y, shareMonth.m), 'کل محاسباتی هر سهم (مقرر + سود)', scheduledPerShareThrough(data.settings, shareMonth.y, shareMonth.m) + pos.profitPerShare],
      ['وام‌های برنامه‌ریزی‌شده (بیرون از نقد و طلب)', pos.plannedLoanPrincipal],
    ],
  };
  const rateRows: XlsxValue[][] = [];
  const changes = new Map((data.settings.monthlyRateChanges ?? []).map((c) => [c.year * 12 + c.month, c.rate]));
  for (let k = ERA_START.year * 12 + ERA_START.month - 1; k < (EXPORT_LAST_YEAR + 1) * 12; k += 1) {
    const y = Math.floor(k / 12);
    const m = (k % 12) + 1;
    rateRows.push([null, y, JALALI_MONTHS[m - 1], rateRows.length === 0 ? rateOf(data.settings, y, m) : (changes.get(y * 12 + m) ?? null), rateOf(data.settings, y, m)]);
  }
  const s10: XlsxOutSheet = {
    name: '10-تنظیمات',
    headerRows: [6],
    rows: [['تنظیمات صندوق | مبلغ مقرر ماهانهٔ هر سهم'], ['نرخ جدید از ماه انتخابی به بعد اعمال می‌شود و گذشته را عوض نمی‌کند.'], [], [], [], [null, 'سال شمسی', 'ماه شمسی', 'مبلغ جدید از این ماه (ریال)', 'مبلغ مقرر قابل‌اعمال / هر سهم (ریال)'], ...rateRows],
  };
  const s11: XlsxOutSheet = {
    name: '11-راهنمای فایل',
    rows: [
      ['راهنمای فایل خروجی'],
      ['این فایل از برنامه ساخته شده است؛ مقدارها فرمول ندارند. ساختار شیت‌های ۰۱، ۰۲، ۰۴، ۰۵، ۰۸، ۰۹ و ۱۰ با قالب درون‌ریزی یکی است.'],
      ['عکس فیش‌ها در این فایل نیست؛ برای بازگردانی کامل از «فایل پشتیبان» برنامه استفاده کنید.'],
      ['این فایل اطلاعات شخصی اعضا را دارد؛ آن را فقط برای افراد مجاز بفرستید.'],
    ],
  };
  const overdue = overdueList(report, today);
  const s12: XlsxOutSheet = {
    name: '12-معوق‌ها',
    headerRows: [4],
    rows: [
      title('اقساط معوق'),
      ['تاریخ گزارش', shortDate(today), 'تعداد قسط معوق', overdue.length, 'جمع معوق (ریال)', report.overdueTotal],
      [],
      ['ردیف', 'نام وام‌گیرنده', 'کد وام', 'شمارهٔ قسط', 'سررسید', 'روز تأخیر', 'مبلغ قسط (ریال)', 'وصول (ریال)', 'مانده (ریال)'],
      ...overdue.map(({ loan, installment: o, daysLate }, i): XlsxValue[] => [
        i + 1, loan.borrowerName, loan.id, o.n, o.due ? `${o.due.jy}/${String(o.due.jm).padStart(2, '0')}/${String(o.due.jd).padStart(2, '0')}` : null, daysLate, o.amount, o.received, o.remaining,
      ]),
    ],
  };
  return [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12];
}

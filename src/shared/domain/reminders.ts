/**
 * یادآورهای خودکار صندوق (خالص و قابل آزمون):
 * - واریز ماهانه: روزهای ۱ و ۵ هر ماه — فقط برای اعضایی که آن ماه را هنوز واریز نکرده‌اند.
 * - قسط وام: یک روز قبل از سررسید هر قسط — فقط اگر آن قسط پرداخت/تأیید نشده باشد.
 * خروجی = «بذر پیام» با برچسب یکتا تا هرگز دوبار ارسال نشود.
 */

import { installmentSchedule, isLoanPlanned } from '@/shared/domain/calc';
import type { Loan, Member, Payment, InstallmentReceipt, ISODate } from '@/shared/domain/types';
import { isoToJalali, todayISO } from '@/shared/utils/jalali';

export interface ReminderSeed {
  /** برچسب یکتا برای جلوگیری از ارسال تکراری */
  tag: string;
  /** کد عضو گیرنده */
  toMemberId: string;
  body: string;
}

export const REMINDER_MONTHLY_BODY =
  'با سلام و احترام، لطفاً نسبت به واریز ماهانهٔ خود اقدام فرمایید. با تشکر، مدیر صندوق قرض‌الحسنه شب‌زنده‌داران';

export function reminderLoanBody(dueLabel: string): string {
  return `با سلام و احترام، سررسید قسط وام شما ${dueLabel} است؛ لطفاً نسبت به پرداخت آن اقدام فرمایید. با تشکر، مدیر صندوق قرض‌الحسنه شب‌زنده‌داران`;
}

/** افزودن یک روز به تاریخ میلادی (ISO) */
function nextISO(iso: ISODate): ISODate {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * یادآور واریز ماهانه — فقط روزهای ۱ و ۵ ماه شمسی.
 * اگر عضو در همان ماه واریز «تأییدشده» داشته باشد، پیام نمی‌گیرد.
 */
export function monthlyDepositReminders(
  members: Member[],
  payments: Payment[],
  year: number,
  month: number,
  dayOfMonth: number,
): ReminderSeed[] {
  if (dayOfMonth !== 1 && dayOfMonth !== 5) return [];
  const seeds: ReminderSeed[] = [];
  for (const m of members) {
    if (m.status !== 'active' || m.shares <= 0) continue;
    const paid = payments.some(
      (p) => p.memberId === m.id && p.year === year && p.month === month && p.review === 'confirmed',
    );
    if (paid) continue;
    seeds.push({
      tag: `rem:dep:${m.id}:${year}-${month}:${dayOfMonth}`,
      toMemberId: m.id,
      body: REMINDER_MONTHLY_BODY,
    });
  }
  return seeds;
}

/**
 * یادآور قسط وام — برای قسطی که سررسیدش «فردا» است و هنوز پرداخت/تأیید نشده.
 */
export function loanInstallmentReminders(
  loans: Loan[],
  receipts: InstallmentReceipt[],
  today: ISODate = todayISO(),
): ReminderSeed[] {
  const tomorrow = isoToJalali(nextISO(today));
  const seeds: ReminderSeed[] = [];
  for (const loan of loans) {
    if (loan.borrowerType !== 'member' || !loan.memberUsername || isLoanPlanned(loan)) continue;
    // «پرداخت‌شده» = ثبت رسید/شمار اعلامیِ تأییدشدهٔ حسابدار (شمار اقساط مؤثر)
    const rows = installmentSchedule(loan, today, receipts);
    for (const row of rows) {
      if (row.status === 'paid') continue;
      if (row.due.jy !== tomorrow.jy || row.due.jm !== tomorrow.jm || row.due.jd !== tomorrow.jd) continue;
      seeds.push({
        tag: `rem:loan:${loan.id}:${row.n}`,
        toMemberId: loan.memberUsername,
        body: reminderLoanBody(`فردا (${row.due.jd}/${row.due.jm}/${row.due.jy})`),
      });
    }
  }
  return seeds;
}

/** فیلتر بذرهایی که قبلاً ارسال شده‌اند (برچسبشان در پیام‌ها هست) */
export function filterNewSeeds(seeds: ReminderSeed[], existingTags: (string | null | undefined)[]): ReminderSeed[] {
  const seen = new Set(existingTags.filter(Boolean));
  return seeds.filter((s) => !seen.has(s.tag));
}

/* ——— اقساط معوق (سررسید گذشته و پرداخت‌نشده) ——— */

/** فقط اقساطی اعلان می‌شوند که سررسیدشان در همین ماه یا ماه قبل شمسی بوده (معوقه‌های خیلی قدیمی شلوغی نسازند) */
export const OVERDUE_ALERT_MONTHS_BACK = 1;

export interface OverdueAlert {
  loanId: string;
  n: number;
  memberUsername: string;
  borrowerName: string;
  amount: number;
  dueLabel: string;
}

export function overdueInstallmentAlerts(
  loans: Loan[],
  receipts: InstallmentReceipt[],
  today: ISODate = todayISO(),
): OverdueAlert[] {
  const t = isoToJalali(today);
  const out: OverdueAlert[] = [];
  for (const loan of loans) {
    if (loan.borrowerType !== 'member' || !loan.memberUsername || isLoanPlanned(loan)) continue;
    if ((loan.status ?? 'active') !== 'active') continue;
    for (const row of installmentSchedule(loan, today, receipts)) {
      if (row.status !== 'due') continue;
      const d = row.due;
      // سررسیدِ امروز معوق نیست؛ فقط گذشته
      const before = d.jy < t.jy || (d.jy === t.jy && d.jm < t.jm) || (d.jy === t.jy && d.jm === t.jm && d.jd < t.jd);
      if (!before) continue;
      const monthsBack = (t.jy - d.jy) * 12 + (t.jm - d.jm);
      if (monthsBack > OVERDUE_ALERT_MONTHS_BACK) continue;
      out.push({
        loanId: loan.id,
        n: row.n,
        memberUsername: loan.memberUsername,
        borrowerName: loan.borrowerName,
        amount: row.remaining,
        dueLabel: `${d.jd}/${d.jm}/${d.jy}`,
      });
    }
  }
  return out;
}

export function overdueMemberBody(a: OverdueAlert): string {
  return `با سلام و احترام، قسط ${a.n} وام شما با سررسید ${a.dueLabel} هنوز پرداخت/ثبت نشده و معوق است. لطفاً هرچه زودتر پرداخت کنید یا فیش آن را ثبت نمایید. با تشکر، مدیر صندوق قرض‌الحسنه شب‌زنده‌داران`;
}

export function overdueStaffBody(a: OverdueAlert): string {
  return `قسط معوق: ${a.borrowerName} — قسط ${a.n} وام ${a.loanId} با سررسید ${a.dueLabel} هنوز ثبت/پرداخت نشده است.`;
}

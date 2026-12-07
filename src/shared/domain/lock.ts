/** قفل ماه: ماه‌های قفل‌شده (مثل '1405-09') — ثبت/ویرایش واریز و یادآور آن ماه بسته است. */

export function monthLockKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function isMonthLocked(lockedMonths: string[] | undefined, year: number, month: number): boolean {
  return (lockedMonths ?? []).includes(monthLockKey(year, month));
}

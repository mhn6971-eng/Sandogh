/**
 * محافظت از رمزهای محلی هنگام «دریافت اول از سرور» (firstContact):
 * اگر در این نشست رمزی عوض شده باشد و هنوز به سرور نرسیده باشد،
 * دریافت اول نباید آن را با حالت کهنهٔ سرور بازنویسی کند.
 */

import type { AppData } from './types';

/**
 * @param remote دادهٔ دریافتی از سرور
 * @param local دادهٔ فعلی دستگاه (قبل از دریافت)
 * @param editedUsernames نام‌های کاربری که رمز/پرچم «عوض رمز»‌شان در این نشست محلی تغییر کرده
 * @returns [دادهٔ نهایی، آیا رمز محلی‌ای حفظ شد]
 */
export function preserveEditedPasswords(
  remote: AppData,
  local: AppData,
  editedUsernames: ReadonlySet<string>,
): [AppData, boolean] {
  if (editedUsernames.size === 0) return [remote, false];
  const localByUser = new Map(local.accounts.map((a) => [a.username, a] as const));
  let kept = false;
  const accounts = remote.accounts.map((a) => {
    const loc = localByUser.get(a.username);
    if (!loc || !editedUsernames.has(a.username)) return a;
    if (loc.passwordHash === a.passwordHash && loc.mustChangePassword === a.mustChangePassword) return a;
    kept = true;
    return { ...a, passwordHash: loc.passwordHash, mustChangePassword: loc.mustChangePassword };
  });
  if (!kept) return [remote, false];
  return [{ ...remote, accounts }, true];
}

/**
 * پرچم‌های ویژگی.
 *
 * SUPABASE_AUTH: ورود با حساب‌های Supabase و همگام‌سازی با sync-v2 (به‌جای ورود محلی و توکن ثابت).
 * پیش‌فرض خاموش است. برای تست روی وب، آدرس را با ?sbauth=1 باز کنید (روشن می‌شود و در مرورگر
 * همین دستگاه می‌ماند)؛ با ?sbauth=0 خاموش می‌شود. کاربران عادی چیزی نمی‌بینند.
 */

const SUPABASE_AUTH_KEY = 'sandogh-shab:feature:supabase-auth';

function readSupabaseAuthFlag(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const query = new URLSearchParams(window.location.search).get('sbauth');
    if (query === '1') window.localStorage.setItem(SUPABASE_AUTH_KEY, '1');
    if (query === '0') window.localStorage.removeItem(SUPABASE_AUTH_KEY);
    return window.localStorage.getItem(SUPABASE_AUTH_KEY) === '1';
  } catch {
    return false;
  }
}

export const FEATURES = {
  SUPABASE_AUTH: readSupabaseAuthFlag(),
} as const;

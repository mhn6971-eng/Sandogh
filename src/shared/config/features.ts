/**
 * پرچم‌های ویژگی.
 *
 * SUPABASE_AUTH: ورود با حساب‌های Supabase و همگام‌سازی با sync-v2 (روشن برای همه).
 * برای برگشت اضطراری به ورود قدیمی، آدرس برنامه را با ?sbauth=0 باز کنید (در همین مرورگر می‌ماند)؛
 * با ?sbauth=1 دوباره به حالت عادی (روشن) برمی‌گردد.
 */

const SUPABASE_AUTH_KEY = 'sandogh-shab:feature:supabase-auth';

function readSupabaseAuthFlag(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (!window.localStorage) return true;
    const query = new URLSearchParams(window.location.search).get('sbauth');
    if (query === '0') window.localStorage.setItem(SUPABASE_AUTH_KEY, '0');
    if (query === '1') window.localStorage.removeItem(SUPABASE_AUTH_KEY);
    return window.localStorage.getItem(SUPABASE_AUTH_KEY) !== '0';
  } catch {
    return true;
  }
}

export const FEATURES = {
  SUPABASE_AUTH: readSupabaseAuthFlag(),
} as const;

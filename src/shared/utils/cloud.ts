/**
 * همگام‌سازی ابری (Supabase — تابع sync) — «آنلاین» شدن برنامه.
 * مدل: یک سند JSON (کل AppData) + شمارندهٔ revision با قفل خوش‌بینانه.
 * دسترسی فقط با «توکن همگام‌سازی» (در تنظیمات) — جدول مستقیم در دسترس نیست.
 */

export interface CloudConfig {
  /** آدرس پروژهٔ Supabase (بدون اسلش انتهایی) */
  url: string;
  /** توکن همگام‌سازی (سری — در تنظیمات وارد می‌شود) */
  token: string;
}

export interface CloudSnapshot {
  revision: number;
  data: unknown | null;
}

export type SyncPlan =
  | { action: 'up-to-date' }
  | { action: 'push'; baseRevision: number }
  | { action: 'pull'; server: CloudSnapshot }
  /** برخورد: تغییرات محلی برنده است (نسخهٔ سرور پشتیبان گرفته می‌شود) */
  | { action: 'force-push'; baseRevision: number; server: CloudSnapshot };

/**
 * تصمیم همگام‌سازی — خالص و قابل‌آزمون.
 * قواعد: سرور مرجعِ نسخه‌های دیگر است؛ اگر هر دو طرف تغییر کرده باشند،
 * تغییرات محلی با پشتیبان‌گیری خودکار از نسخهٔ سرور ارسال می‌شود (LWW).
 */
export function planSync(server: CloudSnapshot, localRevision: number, dirty: boolean): SyncPlan {
  if (server.revision === localRevision) {
    return dirty ? { action: 'push', baseRevision: localRevision } : { action: 'up-to-date' };
  }
  if (server.revision > localRevision) {
    if (!dirty) return { action: 'pull', server };
    return { action: 'force-push', baseRevision: server.revision, server };
  }
  // سرور قدیمی‌تر از ما (مثلاً ریست شده) → ارسال با مبنای نسخهٔ سرور
  return { action: 'push', baseRevision: server.revision };
}

type GetResult = { ok: true; snapshot: CloudSnapshot } | { ok: false; error: string };
type PostResult = { ok: true; revision: number } | { ok: false; error: string };

function functionUrl(cfg: CloudConfig): string {
  return `${cfg.url.replace(/\/+$/, '')}/functions/v1/sync`;
}

function headers(cfg: CloudConfig): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-sync-token': cfg.token,
    // کلید publishable برای دروازهٔ توابع Supabase (عمومی و بی‌خطر)
    apikey: 'sb_publishable_HaMAch91GoIvHa7q4hHO8A_34e92a0R',
    authorization: 'Bearer sb_publishable_HaMAch91GoIvHa7q4hHO8A_34e92a0R',
  };
}

export async function cloudGet(cfg: CloudConfig): Promise<GetResult> {
  try {
    const res = await fetch(functionUrl(cfg), { method: 'GET', headers: headers(cfg) });
    const body = await res.json();
    if (!res.ok || !body?.ok) return { ok: false, error: String(body?.error ?? res.status) };
    return { ok: true, snapshot: { revision: Number(body.revision) || 0, data: body.data ?? null } };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function cloudPost(cfg: CloudConfig, data: unknown, baseRevision: number): Promise<PostResult> {
  try {
    const res = await fetch(functionUrl(cfg), {
      method: 'POST',
      headers: headers(cfg),
      body: JSON.stringify({ data, baseRevision }),
    });
    const body = await res.json();
    if (!res.ok || !body?.ok) return { ok: false, error: String(body?.error ?? res.status) };
    return { ok: true, revision: Number(body.revision) || 0 };
  } catch {
    return { ok: false, error: 'network' };
  }
}

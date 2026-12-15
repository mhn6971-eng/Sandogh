/**
 * همگام‌سازی ابری (Supabase — تابع sync) — «آنلاین» شدن برنامه.
 * مدل: یک سند JSON (کل AppData) + شمارندهٔ revision با قفل خوش‌بینانه.
 * دسترسی فقط با نشست Supabase کاربر (sync-v2) — جدول مستقیم در دسترس نیست.
 */

const SUPABASE_KEY_PUBLIC = 'sb_publishable_HaMAch91GoIvHa7q4hHO8A_34e92a0R';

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

type PostResult = { ok: true; revision: number } | { ok: false; error: string };

/* ——— sync-v2: نشست Supabase (Bearer) به‌جای توکن ثابت ———
 * خواندن/نوشتن بر اساس نقش روی سرور فیلتر می‌شود (عضو فقط داده‌های خودش).
 */

export interface CloudSnapshotV2 extends CloudSnapshot {
  role: string;
  mustChangePassword: boolean;
}

export function syncV2Url(url: string): string {
  return `${url.trim().replace(/\/+$/, '')}/functions/v1/sync-v2`;
}

function headersV2(accessToken: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    apikey: SUPABASE_KEY_PUBLIC,
    authorization: `Bearer ${accessToken}`,
  };
}

/** گزارش تغییرات (فقط حسابدار) */
export interface AuditRowView {
  id: number;
  occurred_at: string;
  actor_name: string | null;
  actor_role: string | null;
  entity_table: string;
  entity_id: string | null;
  operation: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export async function cloudHistoryV2(url: string, accessToken: string): Promise<{ ok: true; rows: AuditRowView[] } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${syncV2Url(url)}?history=1`, { method: 'GET', headers: headersV2(accessToken) });
    const body = await res.json();
    if (!res.ok || !body?.ok) return { ok: false, error: String(body?.error ?? res.status) };
    return { ok: true, rows: Array.isArray(body.rows) ? (body.rows as AuditRowView[]) : [] };
  } catch {
    return { ok: false, error: 'network' };
  }
}

/** ثبت «ورود» در گزارش تغییرات (بی‌اثر روی داده‌ها) */
export async function cloudLoginEventV2(url: string, accessToken: string): Promise<void> {
  try {
    await fetch(`${syncV2Url(url)}?event=login`, { method: 'GET', headers: headersV2(accessToken) });
  } catch {
    // ثبت ورود نباید ورود را خراب کند
  }
}

export async function cloudGetV2(url: string, accessToken: string): Promise<{ ok: true; snapshot: CloudSnapshotV2 } | { ok: false; error: string }> {
  try {
    const res = await fetch(syncV2Url(url), { method: 'GET', headers: headersV2(accessToken) });
    const body = await res.json();
    if (!res.ok || !body?.ok) return { ok: false, error: String(body?.error ?? res.status) };
    return {
      ok: true,
      snapshot: {
        revision: Number(body.revision) || 0,
        data: body.data ?? null,
        role: String(body.role ?? ''),
        mustChangePassword: body.mustChangePassword === true,
      },
    };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function cloudPostV2(url: string, accessToken: string, data: unknown, baseRevision: number): Promise<PostResult> {
  try {
    const res = await fetch(syncV2Url(url), {
      method: 'POST',
      headers: headersV2(accessToken),
      body: JSON.stringify({ data, baseRevision }),
    });
    const body = await res.json();
    if (!res.ok || !body?.ok) return { ok: false, error: String(body?.error ?? res.status) };
    return { ok: true, revision: Number(body.revision) || 0 };
  } catch {
    return { ok: false, error: 'network' };
  }
}

/**
 * همگام‌سازی ابری (Supabase — تابع sync) — «آنلاین» شدن برنامه.
 * مدل: یک سند JSON (کل AppData) + شمارندهٔ revision با قفل خوش‌بینانه.
 * دسترسی فقط با نشست Supabase کاربر (sync-v2) — جدول مستقیم در دسترس نیست.
 */

import { timeoutFetch } from '@/shared/utils/timeout-fetch';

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

type SyncItem = { id: string };
type MemberRow = SyncItem & { phone?: string; nationalId?: string; fatherName?: string; fullName?: string; profileCompletedAt?: string | null };
interface SyncDoc {
  members: MemberRow[];
  payments: (SyncItem & { review?: string })[];
  loanRequests: (SyncItem & { status?: string })[];
  messages: SyncItem[];
}

/** شناسه‌هایی که این دستگاه از سرور دیده است — تا موردِ حذف‌شده دوباره برنگردد */
export function syncedIds(d: SyncDoc): string[] {
  return [...d.payments, ...d.loanRequests, ...d.messages].map((i) => i.id);
}

/**
 * هنگام force-push حسابدار: ثبت‌های تازهٔ اعضا که روی سرور رسیده و این دستگاه هنوز ندیده (واریز و درخواستِ
 * در انتظار، پیام، تکمیل پروفایل) به دادهٔ محلی اضافه می‌شود تا ارسال او آن‌ها را پاک نکند.
 */
export function mergeServerAdditions<T extends SyncDoc>(local: T, server: T, seenIds: readonly string[] = []): T {
  const seen = new Set(seenIds);
  const missing = <I extends SyncItem>(mine: I[], theirs: I[], keep: (i: I) => boolean): I[] => {
    const ids = new Set(mine.map((i) => i.id));
    return theirs.filter((i) => !ids.has(i.id) && !seen.has(i.id) && keep(i));
  };
  const payments = missing(local.payments, server.payments, (p) => p.review === 'pending');
  const loanRequests = missing(local.loanRequests, server.loanRequests, (r) => r.status === 'pending');
  const messages = missing(local.messages, server.messages, () => true);
  const completed = new Map(server.members.filter((m) => m.profileCompletedAt).map((m) => [m.id, m]));
  const needsProfile = (m: MemberRow) => !m.profileCompletedAt && completed.has(m.id);
  const profiles = local.members.some(needsProfile);
  if (!profiles && payments.length + loanRequests.length + messages.length === 0) return local;
  return {
    ...local,
    members: profiles
      ? local.members.map((m) => {
          if (!needsProfile(m)) return m;
          const { phone, nationalId, fatherName, fullName, profileCompletedAt } = completed.get(m.id)!;
          return { ...m, phone, nationalId, fatherName, fullName, profileCompletedAt };
        })
      : local.members,
    payments: [...local.payments, ...payments],
    loanRequests: [...loanRequests, ...local.loanRequests],
    messages: [...messages, ...local.messages],
  };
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

export async function cloudGetV2(url: string, accessToken: string): Promise<{ ok: true; snapshot: CloudSnapshotV2 } | { ok: false; error: string }> {
  try {
    const res = await timeoutFetch(syncV2Url(url), { method: 'GET', headers: headersV2(accessToken) }, 30_000);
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

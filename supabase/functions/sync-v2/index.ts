// sync-v2: role-filtered read/write of fund_state. Requires a Supabase Auth JWT whose
// fund_user_profiles row is active. Accounts (password hashes) are never returned and never overwritten by clients.
// The merge rules below must match merge.ts (checked by tests/sync-v2-merge.test.ts).
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function getSecretKey() {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
    return typeof keys.default === 'string' ? keys.default : '';
  } catch {
    return '';
  }
}

const projectUrl = Deno.env.get('SUPABASE_URL') || '';
const secretKey = getSecretKey();
const admin = createClient(projectUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

function tokenIssuedAtMs(token: string) {
  try {
    const encoded = token.split('.')[1];
    if (!encoded) return null;
    const base64 = encoded.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const payload = JSON.parse(atob(base64));
    return Number.isFinite(payload.iat) ? Number(payload.iat) * 1000 : null;
  } catch {
    return null;
  }
}

// deno-lint-ignore no-explicit-any
type Doc = Record<string, any>;

const arr = (v: unknown): Doc[] => (Array.isArray(v) ? (v as Doc[]) : []);

/** Fields a member may change on their own member record. */
const MEMBER_EDITABLE_FIELDS = ['phone', 'nationalId', 'fatherName', 'fullName', 'profileCompletedAt'] as const;

/** Staff (manager/accountant): client document wins, but accounts (password hashes) stay as on the server. */
function mergeForStaff(server: Doc, client: Doc): Doc {
  return { ...client, accounts: server.accounts ?? [] };
}

/**
 * Member: may only change their own member-record profile fields, add new payments,
 * new loan requests, and new messages they sent. Everything else is kept exactly as on the server.
 */
function mergeForMember(server: Doc, client: Doc, memberCode: string): Doc | null {
  const code = memberCode.toUpperCase();
  const serverMembers = arr(server.members);
  const me = serverMembers.find((m) => String(m.username ?? '').toUpperCase() === code);
  if (!me) return null;

  const clientMe = arr(client.members).find((m) => m.id === me.id);
  const members = serverMembers.map((m) => {
    if (m.id !== me.id || !clientMe) return m;
    const next = { ...m };
    for (const f of MEMBER_EDITABLE_FIELDS) if (f in clientMe) next[f] = clientMe[f];
    return next;
  });

  const serverPayments = arr(server.payments);
  const serverPaymentIds = new Set(serverPayments.map((p) => p.id));
  const ownServerPayments = serverPayments.filter((p) => p.memberId === me.id);
  // A member cannot approve their own payment: new rows always wait for the accountant.
  const newOwnPayments = arr(client.payments)
    .filter((p) => p.memberId === me.id && !serverPaymentIds.has(p.id))
    .map((p) => ({ ...p, review: 'pending', bankMatched: false }));
  const payments = [
    ...serverPayments.filter((p) => p.memberId !== me.id),
    ...ownServerPayments,
    ...newOwnPayments,
  ];

  const serverMessages = arr(server.messages);
  const serverMessageIds = new Set(serverMessages.map((m) => m.id));
  const newOwnMessages = arr(client.messages).filter(
    (m) => m.fromMemberId === me.id && !serverMessageIds.has(m.id),
  );
  const messages = [...serverMessages, ...newOwnMessages];

  // Loan requests: a member may only add their own, always waiting for a decision.
  const serverRequests = arr(server.loanRequests);
  const serverRequestIds = new Set(serverRequests.map((r) => r.id));
  const newOwnRequests = arr(client.loanRequests)
    .filter((r) => r.memberId === me.id && !serverRequestIds.has(r.id))
    .map((r) => ({ ...r, status: 'pending', reason: null }));
  const loanRequests = [...newOwnRequests, ...serverRequests];

  return { ...server, members, payments, messages, loanRequests };
}

function memberView(data: Doc, memberCode: string) {
  const members = arr(data.members);
  const me = members.find((m) => String(m.username ?? '').toUpperCase() === memberCode) ?? null;
  if (!me) return null;
  const loans = arr(data.loans).filter((l) => String(l.memberUsername ?? '').toUpperCase() === memberCode);
  const loanIds = new Set(loans.map((l) => l.id));
  return {
    version: data.version,
    settings: data.settings ?? {},
    // خلاصهٔ کل صندوق (فقط عدد، بدون نام اعضا) برای نمایش «هر سهم»
    fundSummary: data.fundSummary ?? null,
    members: [me],
    loans,
    installmentReceipts: arr(data.installmentReceipts).filter((r) => loanIds.has(r.loanId)),
    payments: arr(data.payments).filter((p) => p.memberId === me.id),
    messages: arr(data.messages).filter((m) => m.toMemberId === me.id || m.fromMemberId === me.id),
    accounts: [],
    expenses: [],
    loanRequests: arr(data.loanRequests).filter((r) => r.memberId === me.id),
    loanChecks: [],
    balanceReviews: [],
    notifications: [],
  };
}

// ——— ممیزی: نسخهٔ داخلی audit.ts (برای استقرار یک‌فایلی؛ همین منطق است). ———
// Audit trail for fund_state changes: pure functions (no I/O) so they can be tested.
// Each row records WHO (actor username + role), WHAT (collection + item id), and a SHORT
// summary. Values of settings and personal fields are never copied — only keys that changed.


export type AuditOp = 'INSERT' | 'UPDATE' | 'DELETE';

export interface AuditRow {
  entity_table: string;
  entity_id: string;
  operation: AuditOp;
  old_data: Doc | null;
  new_data: Doc | null;
}

export const AUDITED_COLLECTIONS = [
  'members',
  'payments',
  'loans',
  'installmentReceipts',
  'expenses',
  'loanChecks',
  'balanceReviews',
] as const;

/** فقط تنظیماتی که به موجودی و محاسبهٔ صندوق مربوط‌اند ثبت می‌شوند (نه متن، رنگ، پوشه و…) */
export const REPORTED_SETTINGS = [
  'announcedAccountBalance',
  'bankBaseDate',
  'bankReconciled',
  'monthlyRateChanges',
  'plannedExpenseNextMonth',
  'monthlyRatePerShare',
  'basePerShareUntilAban1405',
  'totalContractualProfit',
  'profitMonths',
  'latePenaltyRialPerMonth',
  'defaultLoanProfitRate',
  'defaultLoanProfitRateOther',
  'fundLoanMonthlyInstallment',
  'fundLoanMonths',
  'fundLoanStartYear',
  'fundLoanStartMonth',
  'fundLoanPaidMonths',
  'fundLoanInstallments',
  'onLoanPrincipal',
  'onLoanMonths',
  'onLoanRatePercent',
  'onLoanInstallments',
] as const;

/** جداول/ردیف‌های غیرِ تغییرِ مالی (پیام، درخواست، ورود) هرگز در گزارش نمی‌آیند */
const EXCLUDED_TABLES = new Set(['fund_state.messages', 'fund_state.loanRequests', 'fund_state.session']);

/** آیا این ردیف در «ثبت تغییرات» نشان داده شود؟ (برای فیلتر ردیف‌های قدیمی هم استفاده می‌شود) */
export function isReportable(entityTable: string, newData: Doc | null, oldData: Doc | null): boolean {
  if (EXCLUDED_TABLES.has(entityTable)) return false;
  if (entityTable === 'fund_state.settings') {
    const changed: unknown = (newData ?? oldData)?.changed;
    return Array.isArray(changed) && changed.some((k) => (REPORTED_SETTINGS as readonly string[]).includes(String(k)));
  }
  return true;
}

/** فیلدهایی که با هر همگام‌سازی خودبه‌خود عوض می‌شوند و گزارش نمی‌شوند */
const NOISE_KEYS = new Set(['syncedAt', 'updatedAt', 'revision', 'created_at', 'updated_at']);

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** نام‌ها برای خلاصه: عضو (کد و نام) و وام (نام وام‌گیرنده و قرارداد) از داده‌های همین تغییر */
export interface Ctx {
  members: Map<string, Doc>;
  loans: Map<string, Doc>;
}

function buildCtx(before: Doc, after: Doc): Ctx {
  const members = new Map<string, Doc>();
  const loans = new Map<string, Doc>();
  for (const doc of [before, after]) {
    for (const m of itemsOf(doc, 'members').values()) members.set(String(m.id), m);
    for (const l of itemsOf(doc, 'loans').values()) loans.set(String(l.id), l);
  }
  return { members, loans };
}

function memberLabel(ctx: Ctx, memberId: unknown): string {
  const m = ctx.members.get(str(memberId));
  if (!m) return str(memberId);
  return `${str(m.code ?? m.username)} — ${str(m.fullName)}`;
}

function borrowerOf(ctx: Ctx, loanId: unknown): string {
  const l = ctx.loans.get(str(loanId));
  return l ? str(l.borrowerName ?? l.memberUsername) : '';
}

/** تعداد اقساط تیک‌خورده = دستی + فیش‌ها (هم‌ارز با منطق برنامه) */
export function paidOf(loan: Doc, receipts: Doc[]): number {
  const n = Number(loan.installments) || 0;
  const m = Number(loan.paidInstallments) || 0;
  const principal = Number(loan.principal) || 0;
  const profit = Number(loan.profit) || 0;
  if (n <= 0) return m;
  const inst = (principal + profit) / n;
  if (inst <= 0) return m;
  const sum = receipts
    .filter((r) => str(r.loanId) === str(loan.id))
    .reduce((s, r) => s + (Number(r.amount) || 0), 0);
  return Math.min(n, m + Math.floor(sum / inst));
}

/** فیش قسط: از کدام قسط به کدام قسط رسید (قبل و بعد از این تغییر) */
function receiptPaid(loanId: string, before: Doc, after: Doc): { from: number; to: number } | null {
  const bLoan = itemsOf(before, 'loans').get(loanId);
  const aLoan = itemsOf(after, 'loans').get(loanId);
  if (!bLoan && !aLoan) return null;
  const bReceipts = Array.isArray(before.installmentReceipts) ? (before.installmentReceipts as Doc[]) : [];
  const aReceipts = Array.isArray(after.installmentReceipts) ? (after.installmentReceipts as Doc[]) : [];
  const from = paidOf((bLoan ?? aLoan) as Doc, bReceipts);
  const to = paidOf((aLoan ?? bLoan) as Doc, aReceipts);
  return { from, to };
}

export function summarize(collection: string, item: Doc, ctx: Ctx = { members: new Map(), loans: new Map() }): string {
  switch (collection) {
    case 'members':
      return `عضو ${str(item.code ?? item.username)} — ${str(item.fullName)}`;
    case 'payments': {
      const date = item.depositDate ? ` · تاریخ واریز ${str(item.depositDate)}` : '';
      return `واریزی ${memberLabel(ctx, item.memberId)} · ${str(item.amount)} ریال · ${str(item.year)}/${str(item.month)}${date}`;
    }
    case 'loans': {
      const who = str(item.borrowerName ?? item.memberUsername);
      return `وام ${str(item.id)} · ${who} · اصل ${str(item.principal)} ریال · ${str(item.installments)} قسط · پرداخت‌شده ${str(item.paidInstallments)}`;
    }
    case 'installmentReceipts': {
      const who = borrowerOf(ctx, item.loanId);
      const date = item.date ? ` · تاریخ ${str(item.date)}` : '';
      const track = item.trackingNumber ? ` · پیگیری ${str(item.trackingNumber)}` : '';
      return `فیش قسط · وام ${str(item.loanId)}${who ? ` (${who})` : ''} · ${str(item.amount)} ریال${date}${track}`;
    }
    case 'expenses': {
      const date = item.date ? ` · ${str(item.date)}` : '';
      return `هزینه «${str(item.title)}» · ${str(item.amount)} ریال${date}`;
    }
    case 'loanChecks':
      return `چک وام · ${str(item.amount)} ریال`;
    case 'messages':
      return `پیام از ${str(item.fromMemberId ?? item.fromUsername ?? 'کاربر')}`;
    case 'loanRequests':
      return `درخواست وام · ${str(item.memberUsername)}`;
    case 'balanceReviews':
      return 'تأییدیهٔ بازبینی موجودی';
    default:
      return collection;
  }
}

function comparable(item: Doc): string {
  const copy: Doc = {};
  for (const k of Object.keys(item).sort()) if (!NOISE_KEYS.has(k)) copy[k] = item[k];
  return JSON.stringify(copy);
}

function changedKeys(before: Doc, after: Doc): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const out: string[] = [];
  for (const k of keys) {
    if (NOISE_KEYS.has(k)) continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out.push(k);
  }
  return out.sort();
}

function itemsOf(doc: Doc, collection: string): Map<string, Doc> {
  const map = new Map<string, Doc>();
  const list = Array.isArray(doc?.[collection]) ? (doc[collection] as Doc[]) : [];
  list.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const id = item.id !== undefined && item.id !== null ? String(item.id) : `${collection}#${index}`;
    map.set(id, item);
  });
  return map;
}

/** تفاوت دو نسخهٔ داده به ردیف‌های گزارش. actor = نام کاربری کسی که تغییر را ثبت کرد. */
export function diffFund(before: Doc, after: Doc, actor: string): AuditRow[] {
  const rows: AuditRow[] = [];
  const ctx = buildCtx(before, after);

  /** برای فیش قسط: شمارهٔ قسطی که این فیش پر کرد (از ... به ...) */
  const withPaid = (collection: string, item: Doc, summary: string): string => {
    if (collection !== 'installmentReceipts') return summary;
    const p = receiptPaid(str(item.loanId), before, after);
    if (!p || p.from === p.to) return summary;
    return `${summary} · قسط ${p.to} (از ${p.from} به ${p.to})`;
  };

  for (const collection of AUDITED_COLLECTIONS) {
    const prev = itemsOf(before, collection);
    const next = itemsOf(after, collection);
    for (const [id, item] of next) {
      const old = prev.get(id);
      if (!old) {
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'INSERT',
          old_data: null,
          new_data: { actor, summary: withPaid(collection, item, summarize(collection, item, ctx)) },
        });
      } else if (comparable(old) !== comparable(item)) {
        const changed = changedKeys(old, item);
        const nd: Doc = { actor, summary: withPaid(collection, item, summarize(collection, item, ctx)), changed };
        // وام: شمار قسط‌های دستی قبل و بعد
        if (collection === 'loans' && changed.includes('paidInstallments')) {
          nd.paid_from = Number(old.paidInstallments) || 0;
          nd.paid_to = Number(item.paidInstallments) || 0;
        }
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'UPDATE',
          old_data: { actor, summary: summarize(collection, old, ctx) },
          new_data: nd,
        });
      }
    }
    for (const [id, old] of prev) {
      if (!next.has(id)) {
        rows.push({
          entity_table: `fund_state.${collection}`,
          entity_id: id,
          operation: 'DELETE',
          old_data: { actor, summary: withPaid(collection, old, summarize(collection, old, ctx)) },
          new_data: null,
        });
      }
    }
  }

  // تنظیمات مالی: نام کلیدهای تغییرکرده؛ برای مانده در حساب مبلغ قبل و بعد (دقیق، حتی ۱ ریال)
  const bs = (before.settings ?? {}) as Doc;
  const as = (after.settings ?? {}) as Doc;
  const keys = changedKeys(bs, as).filter((k) => (REPORTED_SETTINGS as readonly string[]).includes(k));
  if (keys.length > 0) {
    const nd: Doc = { actor, changed: keys };
    if (keys.includes('announcedAccountBalance')) {
      const from = Number(bs.announcedAccountBalance) || 0;
      const to = Number(as.announcedAccountBalance) || 0;
      const diff = to - from;
      nd.from = from;
      nd.to = to;
      nd.summary = `مانده در حساب از ${from} به ${to} ریال (تفاوت ${diff >= 0 ? '+' : ''}${diff})`;
    }
    rows.push({
      entity_table: 'fund_state.settings',
      entity_id: 'settings',
      operation: 'UPDATE',
      old_data: { actor },
      new_data: nd,
    });
  }

  return rows;
}


Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'GET' && req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);

  const authorization = req.headers.get('Authorization') || '';
  const token = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : authorization.trim();
  if (!token) return json({ ok: false, error: 'unauthorized' }, 401);

  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ ok: false, error: 'unauthorized' }, 401);

  const { data: profile } = await admin
    .from('fund_user_profiles')
    .select('username,role,member_code,is_active,must_change_password,auth_valid_after')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (!profile || !profile.is_active) return json({ ok: false, error: 'forbidden' }, 403);
  if (profile.must_change_password && req.method === 'POST') {
    return json({ ok: false, error: 'password-change-required' }, 403);
  }

  const issuedAt = tokenIssuedAtMs(token);
  if (issuedAt === null || issuedAt < Date.parse(profile.auth_valid_after)) {
    return json({ ok: false, error: 'session-expired' }, 401);
  }

  const { data: row, error: rowError } = await admin
    .from('fund_state')
    .select('revision,data')
    .eq('id', 1)
    .maybeSingle();
  if (rowError) return json({ ok: false, error: 'server' }, 500);
  const revision = row ? Number(row.revision) : 0;
  const data: Doc = (row?.data as Doc) ?? {};
  const role = String(profile.role);
  const memberCode = String(profile.member_code ?? '').toUpperCase();

  if (req.method === 'GET') {
    const params = new URL(req.url).searchParams;
    if (params.get('history') === '1') {
      if (role !== 'accountant') return json({ ok: false, error: 'forbidden' }, 403);
      const { data: logs, error: logsErr } = await admin
        .from('fund_audit_log')
        .select('id,occurred_at,actor_user_id,actor_role,entity_table,entity_id,operation,old_data,new_data')
        .order('id', { ascending: false })
        .limit(400);
      if (logsErr) return json({ ok: false, error: 'server' }, 500);
      const ids = [...new Set((logs ?? []).map((l) => l.actor_user_id).filter(Boolean))];
      const names = new Map<string, string>();
      if (ids.length > 0) {
        const { data: people } = await admin.from('fund_user_profiles').select('user_id,username').in('user_id', ids);
        for (const pr of people ?? []) names.set(String(pr.user_id), String(pr.username));
      }
      const rows = (logs ?? [])
        .filter((l) => isReportable(String(l.entity_table), l.new_data as Doc | null, l.old_data as Doc | null))
        .map((l) => ({ ...l, actor_name: names.get(String(l.actor_user_id)) ?? null }));
      return json({ ok: true, rows });
    }
    if (role === 'manager' || role === 'accountant') {
      const { accounts, ...rest } = data;
      void accounts;
      // فهرست حساب‌های فعال مدیر/حسابدار — فقط نام کاربری و نقش؛ رمز هرگز ارسال نمی‌شود
      const { data: staff } = await admin
        .from('fund_user_profiles')
        .select('username,role')
        .in('role', ['manager', 'accountant'])
        .eq('is_active', true);
      const roster = (staff ?? []).map((p) => ({
        username: String(p.username),
        role: String(p.role),
        passwordHash: '',
        mustChangePassword: false,
        email: '',
        memberId: null,
      }));
      return json({ ok: true, revision, role, mustChangePassword: profile.must_change_password === true, data: { ...rest, accounts: roster } });
    }
    if (role === 'member') {
      const view = memberCode ? memberView(data, memberCode) : null;
      if (!view) return json({ ok: false, error: 'forbidden' }, 403);
      return json({ ok: true, revision, role, mustChangePassword: profile.must_change_password === true, data: view });
    }
    return json({ ok: false, error: 'forbidden' }, 403);
  }

  // POST: optimistic concurrency on revision, then role-based merge.
  let body: Doc;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'bad-json' }, 400);
  }
  const client = body?.data;
  if (!client || typeof client !== 'object' || Array.isArray(client)) return json({ ok: false, error: 'no-data' }, 400);
  const base = Number(body.baseRevision ?? -1);
  if (!Number.isFinite(base) || base < 0) return json({ ok: false, error: 'bad-revision' }, 400);
  if (base !== revision) return json({ ok: false, error: 'conflict', revision }, 409);

  const actorName = String(profile.username ?? '').toUpperCase();
  let next: Doc | null = null;
  if (role === 'manager' || role === 'accountant') next = mergeForStaff(data, client);
  else if (role === 'member' && memberCode) next = mergeForMember(data, client, memberCode);
  if (!next) return json({ ok: false, error: 'forbidden' }, 403);

  const patch = await admin
    .from('fund_state')
    .update({ revision: revision + 1, data: next, updated_at: new Date().toISOString() }, { count: 'exact' })
    .eq('id', 1)
    .eq('revision', revision);
  if (patch.error) return json({ ok: false, error: 'server' }, 500);
  if (!patch.count) return json({ ok: false, error: 'conflict' }, 409);

  // نسخهٔ کامل داده برای هر ذخیره (ثبت بدون استثنا و امکان بازگردانی)
  const snap = await admin.from('fund_state_history').insert({
    revision: revision + 1,
    actor_user_id: authData.user.id,
    actor_role: role,
    actor_name: actorName,
    data: next,
  });
  const historyOk = !snap.error;

  // گزارش تغییرات: هر کس (عضو، مدیر، حسابدار) هر تغییری ثبت کند، اینجا می‌آید
  const changes = diffFund(data, next, actorName);
  let auditOk = true;
  for (let i = 0; i < changes.length; i += 200) {
    const chunk = changes.slice(i, i + 200).map((c) => ({
      actor_user_id: authData.user.id,
      actor_role: role,
      ...c,
    }));
    const { error: insErr } = await admin.from('fund_audit_log').insert(chunk);
    if (insErr) auditOk = false;
  }
  return json({ ok: true, revision: revision + 1, audit: auditOk, history: historyOk });
});

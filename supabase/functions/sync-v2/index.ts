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
 * Member: may only change their own member-record profile fields, add new payments
 * and new messages they sent. Everything else is kept exactly as on the server.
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
  const newOwnPayments = arr(client.payments).filter(
    (p) => p.memberId === me.id && !serverPaymentIds.has(p.id),
  );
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

  return { ...server, members, payments, messages };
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
    loanRequests: [],
    loanChecks: [],
    balanceReviews: [],
    notifications: [],
  };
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
    .select('role,member_code,is_active,must_change_password,auth_valid_after')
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
    if (role === 'manager' || role === 'accountant') {
      const { accounts, ...rest } = data;
      void accounts;
      return json({ ok: true, revision, role, mustChangePassword: profile.must_change_password === true, data: rest });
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
  return json({ ok: true, revision: revision + 1 });
});

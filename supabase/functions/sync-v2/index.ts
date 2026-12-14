// sync-v2: read-only, role-filtered view of fund_state.
// Requires a Supabase Auth JWT whose fund_user_profiles row is active.
// Members receive only their own member record, loans, receipts and payments.
// Accounts (password hashes) are never returned.
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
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

function memberView(data: Doc, memberCode: string) {
  const members: Doc[] = Array.isArray(data.members) ? data.members : [];
  const me = members.find((m) => String(m.username ?? '').toUpperCase() === memberCode) ?? null;
  if (!me) return null;
  const loans = (Array.isArray(data.loans) ? data.loans : []).filter(
    (l: Doc) => String(l.memberUsername ?? '').toUpperCase() === memberCode,
  );
  const loanIds = new Set(loans.map((l: Doc) => l.id));
  const receipts = (Array.isArray(data.installmentReceipts) ? data.installmentReceipts : []).filter(
    (r: Doc) => loanIds.has(r.loanId),
  );
  const payments = (Array.isArray(data.payments) ? data.payments : []).filter(
    (p: Doc) => p.memberId === me.id,
  );
  const messages = (Array.isArray(data.messages) ? data.messages : []).filter(
    (m: Doc) => m.toMemberId === me.id || m.fromMemberId === me.id,
  );
  return {
    version: data.version,
    settings: data.settings ?? {},
    members: [me],
    loans,
    installmentReceipts: receipts,
    payments,
    messages,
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
  // Read-only for now. Writes stay on the existing `sync` function until stage 2.
  if (req.method !== 'GET') return json({ ok: false, error: 'method' }, 405);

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

  if (profile.role === 'manager' || profile.role === 'accountant') {
    // Staff keep the full document (accounts with password hashes are stripped).
    const { accounts, ...rest } = data;
    void accounts;
    return json({ ok: true, revision, role: profile.role, data: rest });
  }

  if (profile.role === 'member') {
    const code = String(profile.member_code ?? '').toUpperCase();
    const view = code ? memberView(data, code) : null;
    if (!view) return json({ ok: false, error: 'forbidden' }, 403);
    return json({ ok: true, revision, role: 'member', data: view });
  }

  return json({ ok: false, error: 'forbidden' }, 403);
});

import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
if (!projectUrl || !secretKey) throw new Error('Supabase server credentials are not configured.');

const admin = createClient(projectUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

function normalizeUsername(value: unknown) {
  return String(value ?? '').trim().toUpperCase();
}

function isValidUsername(value: string) {
  return /^[A-Z][A-Z0-9_-]{0,31}$/.test(value);
}

function authAlias(username: string) {
  // Supabase Auth uses email/password internally; this non-deliverable alias is never shown as the username.
  return `${username.toLowerCase()}@members.shabzendeh.invalid`;
}

function temporaryPassword() {
  // Readable, one-time code: avoids lookalike characters and punctuation.
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  let password = '';
  while (password.length < 10) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const byte of bytes) {
      if (byte < limit) password += alphabet[byte % alphabet.length];
      if (password.length === 10) break;
    }
  }
  return password;
}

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

async function verifiedUser(req: Request) {
  const authorization = req.headers.get('Authorization') || '';
  const token = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : authorization.trim();
  if (!token) return { user: null, token: null, response: json({ error: 'ابتدا وارد حساب شوید.' }, 401) };
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return { user: null, token: null, response: json({ error: 'نشست معتبر نیست؛ دوباره وارد شوید.' }, 401) };
  return { user: data.user, token, response: null };
}

async function managerProfile(userId: string) {
  const { data, error } = await admin
    .from('fund_user_profiles')
    .select('role,is_active,must_change_password,auth_valid_after')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  if (data.role !== 'manager' || !data.is_active || data.must_change_password) return null;
  return data;
}

async function writeAccountAudit(actorId: string, operation: 'INSERT' | 'UPDATE', targetId: string, data: Record<string, unknown>) {
  const { error } = await admin.from('fund_audit_log').insert({
    actor_user_id: actorId,
    actor_role: 'manager',
    entity_table: 'fund_user_profiles',
    entity_id: targetId,
    operation,
    old_data: null,
    new_data: data,
  });
  return !error;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'روش درخواست پشتیبانی نمی‌شود.' }, 405);

  const { user: actor, token, response } = await verifiedUser(req);
  if (response) return response;
  const actorRole = await managerProfile(actor!.id);
  if (!actorRole) return json({ error: 'فقط مدیر فعال اجازهٔ مدیریت حساب‌ها را دارد.' }, 403);
  const issuedAt = tokenIssuedAtMs(token!);
  if (issuedAt === null || issuedAt < Date.parse(actorRole.auth_valid_after)) {
    return json({ error: 'نشست قبلی است؛ دوباره وارد شوید.' }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'درخواست نامعتبر است.' }, 400);
  }

  const action = String(body.action ?? '');
  const username = normalizeUsername(body.username);
  if (!isValidUsername(username)) return json({ error: 'نام کاربری معتبر نیست.' }, 400);

  if (action === 'create') {
    const role = String(body.role ?? '');
    if (!['member', 'accountant', 'manager'].includes(role)) return json({ error: 'نقش نامعتبر است.' }, 400);
    const memberCode = role === 'member' ? username : null;
    if (role === 'member') {
      const { data: member, error } = await admin
        .from('fund_members')
        .select('member_code,is_active')
        .eq('member_code', memberCode)
        .maybeSingle();
      if (error || !member || !member.is_active) return json({ error: 'عضو فعال با این کد پیدا نشد.' }, 404);
    }

    const { data: existing } = await admin
      .from('fund_user_profiles')
      .select('user_id')
      .eq('username', username)
      .maybeSingle();
    if (existing) return json({ error: 'برای این نام کاربری قبلاً حساب ساخته شده است.' }, 409);

    const temp = temporaryPassword();
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: authAlias(username),
      password: temp,
      email_confirm: true,
      app_metadata: { fund_role: role, fund_username: username },
    });
    if (createError || !created.user) return json({ error: 'ساخت حساب ناموفق بود؛ دوباره بررسی و تلاش کنید.' }, 400);

    const { error: profileError } = await admin.from('fund_user_profiles').insert({
      user_id: created.user.id,
      username,
      role,
      member_code: memberCode,
      is_active: true,
      must_change_password: true,
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: 'ثبت مجوز حساب ناموفق بود؛ حساب ناقص پاک شد.' }, 500);
    }

    const auditOk = await writeAccountAudit(actor!.id, 'INSERT', created.user.id, {
      action: 'account_created', username, role, member_code: memberCode,
    });
    return json({
      ok: true,
      username,
      role,
      temporaryPassword: temp,
      mustChangePassword: true,
      auditRecorded: auditOk,
      notice: 'رمز موقت فقط همین بار نمایش داده می‌شود؛ آن را امن و مستقیم به کاربر بدهید.',
    }, 201);
  }

  if (action === 'reset_password') {
    const { data: target, error: targetError } = await admin
      .from('fund_user_profiles')
      .select('user_id,username,role,is_active,must_change_password,auth_valid_after')
      .eq('username', username)
      .maybeSingle();
    if (targetError || !target || !target.is_active) return json({ error: 'حساب فعال پیدا نشد.' }, 404);
    if (target.user_id === actor!.id) return json({ error: 'مدیر نمی‌تواند رمز حساب خودش را از این مسیر بازنشانی کند.' }, 400);

    const temp = temporaryPassword();
    const validAfter = new Date().toISOString();
    const { error: lockError } = await admin.from('fund_user_profiles')
      .update({ must_change_password: true, auth_valid_after: validAfter })
      .eq('user_id', target.user_id);
    if (lockError) return json({ error: 'قفل‌کردن نشست قبلی ناموفق بود؛ رمز تغییر نکرد.' }, 500);

    const { error: passwordError } = await admin.auth.admin.updateUserById(target.user_id, { password: temp });
    if (passwordError) {
      await admin.from('fund_user_profiles').update({
        must_change_password: target.must_change_password,
        auth_valid_after: target.auth_valid_after,
      }).eq('user_id', target.user_id);
      return json({ error: 'تغییر رمز ناموفق بود؛ هیچ رمز تازه‌ای صادر نشد.' }, 500);
    }

    const auditOk = await writeAccountAudit(actor!.id, 'UPDATE', target.user_id, {
      action: 'password_reset', username, role: target.role, must_change_password: true,
    });
    return json({
      ok: true,
      username,
      temporaryPassword: temp,
      mustChangePassword: true,
      auditRecorded: auditOk,
      notice: 'رمز تازه فقط همین بار نمایش داده می‌شود؛ آن را مستقیم به کاربر بدهید.',
    });
  }

  return json({ error: 'عملیات ناشناخته است.' }, 400);
});

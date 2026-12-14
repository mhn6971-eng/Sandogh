// change-fund-password: the signed-in user sets a new password and clears must_change_password.
// Minimum 6 characters (matches the app's 6–8 digit rule). Source kept here for the record;
// deployed to Supabase project eetqijxiskgyagqtsmcp.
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'روش درخواست پشتیبانی نمی‌شود.' }, 405);

  const authorization = req.headers.get('Authorization') || '';
  const token = authorization.toLowerCase().startsWith('bearer ')
    ? authorization.slice(7).trim()
    : authorization.trim();
  if (!token) return json({ error: 'ابتدا وارد حساب شوید.' }, 401);

  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ error: 'نشست معتبر نیست؛ دوباره وارد شوید.' }, 401);

  const { data: profile } = await admin
    .from('fund_user_profiles')
    .select('username,role,is_active,must_change_password,auth_valid_after')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (!profile || !profile.is_active) return json({ error: 'حساب فعال نیست.' }, 403);

  const issuedAt = tokenIssuedAtMs(token);
  if (issuedAt === null || issuedAt < Date.parse(profile.auth_valid_after)) {
    return json({ error: 'نشست قبلی است؛ دوباره وارد شوید.' }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'درخواست نامعتبر است.' }, 400);
  }
  const newPassword = String(body.newPassword ?? '');
  if (newPassword.length < 6 || newPassword.length > 128) {
    return json({ error: 'رمز تازه باید دست‌کم ۶ کاراکتر باشد.' }, 400);
  }

  const { error: passwordError } = await admin.auth.admin.updateUserById(authData.user.id, { password: newPassword });
  if (passwordError) return json({ error: 'تغییر رمز انجام نشد؛ دوباره تلاش کنید.' }, 400);

  const { error: profileUpdateError } = await admin
    .from('fund_user_profiles')
    .update({ must_change_password: false })
    .eq('user_id', authData.user.id);
  if (profileUpdateError) {
    return json({ error: 'رمز عوض شد، اما وضعیت حساب به‌روز نشد. دوباره همین مرحله را انجام دهید.' }, 500);
  }

  const { error: auditError } = await admin.from('fund_audit_log').insert({
    actor_user_id: authData.user.id,
    actor_role: profile.role,
    entity_table: 'fund_user_profiles',
    entity_id: authData.user.id,
    operation: 'UPDATE',
    old_data: { must_change_password: profile.must_change_password },
    new_data: { must_change_password: false, action: 'password_changed' },
  });

  return json({ ok: true, username: profile.username, auditRecorded: !auditError });
});

// standby-push: هر ۵ دقیقه با pg_cron اجرا می‌شود و نسخهٔ صندوق را با امضا به سرور یدک (cloudflare/standby) می‌فرستد.
// اول یک پیام کوتاه می‌فرستد؛ نسخهٔ کامل فقط وقتی می‌رود که چیزی عوض شده یا پشتیبان امروز گرفته نشده باشد.
// memberView باید با sync-v2 یکی بماند (tests/standby.test.ts آن را بررسی می‌کند).
import { createClient } from 'npm:@supabase/supabase-js@2';

const STANDBY_URL = 'https://sandogh-standby.mhn6971.workers.dev';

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

const admin = createClient(Deno.env.get('SUPABASE_URL') || '', getSecretKey(), {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

// deno-lint-ignore no-explicit-any
type Doc = Record<string, any>;

const arr = (v: unknown): Doc[] => (Array.isArray(v) ? (v as Doc[]) : []);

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

/** کلیدها و نشانی کانال‌ها به نسخهٔ عضو روی سرور یدک نمی‌رود */
const PRIVATE_SETTINGS = ['baleBotToken', 'baleChannelId', 'baleBackupChannel', 'baleOverdueChannel', 'driveClientId', 'driveFolderId', 'cloudSyncToken'];

/** نسخهٔ کامل: دادهٔ هر کاربر به اندازهٔ دسترسی خودش + فایل پشتیبان با همان قالب «بازیابی از فایل» برنامه */
export function buildFull(exported: Doc, now: string) {
  const data = exported.data as Doc;
  const views: Doc = { staff: { ...data, accounts: [] } };
  const users: Doc[] = [];
  for (const u of arr(exported.users)) {
    const staff = u.role === 'manager' || u.role === 'accountant';
    if (!staff) {
      const view = u.memberCode ? memberView(data, u.memberCode) : null;
      if (!view) continue;
      const settings = { ...view.settings };
      for (const k of PRIVATE_SETTINGS) delete settings[k];
      views[u.username] = { ...view, settings };
    }
    users.push({ username: u.username, role: u.role, mustChange: u.mustChange === true, salt: u.salt, verifier: u.verifier, view: staff ? 'staff' : u.username });
  }
  const backup = JSON.stringify({ app: 'sandogh', version: 1, exportedAt: now, data: { ...data, accounts: [] } });
  return { kind: 'full', fingerprint: exported.fingerprint, revision: exported.revision, users, views, backup };
}

const enc = new TextEncoder();
const b64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function signingKey(stored: unknown): Promise<CryptoKey> {
  let jwk = stored;
  if (!jwk) {
    const pair = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
    const { data, error } = await admin.rpc('fund_standby_set_key', {
      p_private: await crypto.subtle.exportKey('jwk', pair.privateKey),
      p_public: b64(await crypto.subtle.exportKey('raw', pair.publicKey)),
    });
    if (error || !data) throw new Error('key-store');
    jwk = data;
  }
  return crypto.subtle.importKey('jwk', jwk as JsonWebKey, 'Ed25519', false, ['sign']);
}

async function send(key: CryptoKey, message: Doc): Promise<Doc> {
  const body = enc.encode(JSON.stringify({ ...message, ts: Date.now() }));
  const res = await fetch(`${STANDBY_URL}/push`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': b64(await crypto.subtle.sign('Ed25519', key, body)) },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const reply = await res.json().catch(() => null);
  if (!res.ok || !reply?.ok) throw new Error(`standby ${res.status} ${reply?.error ?? ''}`.trim());
  return reply;
}

Deno.serve(async (req) => {
  const done = (body: Doc, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return done({ ok: false }, 405);
  const { data: config, error } = await admin.rpc('fund_standby_config');
  if (error || !config) return done({ ok: false, error: 'config' }, 500);
  if (req.headers.get('x-standby-secret') !== config.cronSecret) return done({ ok: false }, 401);

  let full = false;
  try {
    const key = await signingKey(config.signingKey);
    const { data: fingerprint, error: fpError } = await admin.rpc('fund_standby_fingerprint');
    if (fpError || !fingerprint) throw new Error('fingerprint');
    let reply = await send(key, { kind: 'ping', fingerprint });
    if (reply.need) {
      const { data: exported, error: exportError } = await admin.rpc('fund_standby_export');
      if (exportError || !exported) throw new Error('export');
      const message = buildFull(exported, new Date().toISOString());
      reply = await send(key, message);
      full = true;
      // سرور یدک پشتیبان را بعد از ذخیره دوباره می‌خواند؛ باید عیناً همان باشد
      if (reply.backupSha !== (await sha256Hex(message.backup))) throw new Error('backup-mismatch');
    }
    await admin.rpc('fund_standby_log', { p_ok: true, p_full: full, p_error: null, p_report: full ? reply : null });
    return done({ ok: true, full });
  } catch (e) {
    await admin.rpc('fund_standby_log', { p_ok: false, p_full: full, p_error: String((e as Error)?.message ?? e).slice(0, 300), p_report: null });
    return done({ ok: false }, 502);
  }
});

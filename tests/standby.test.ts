/**
 * سرور یدک: زنجیرهٔ کامل با کد واقعی — تابع standby-push (سرور اصلی)، worker.ts (Cloudflare) و standby.ts (برنامه).
 * فقط شبکه، پایگاه داده و SQLite با نمونهٔ محلی جایگزین شده‌اند.
 */
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import vm from 'node:vm';

import bcrypt from 'bcryptjs';
import ts from 'typescript';

import worker, { StandbyStore } from '../cloudflare/standby/worker';
import { seedData } from '../src/shared/domain/seed';
import { parseBackup } from '../src/shared/utils/backup';
import { passwordSignIn } from '../src/shared/utils/supabase-auth';
import { standbyBackup, standbyBackups, standbyCredential, standbyHealth, standbyLogin } from '../src/shared/utils/standby';

const PASSWORDS: Record<string, string> = { ADMIN: '482913', N001: '111222', N002: '333444', N003: '555666' };

const fundData = () => ({
  ...seedData(),
  settings: { ...seedData().settings, baleBotToken: 'SECRET-TOKEN', announcedAccountBalance: -2_120_610_000, bankBaseDate: '2026-12-16' },
  members: ['N001', 'N002', 'N003'].map((code, i) => ({ id: `m${i + 1}`, code, username: code, fullName: `عضو ${code}`, shares: 1, status: 'active', profileCompletedAt: '2026-12-10' })),
  loans: [{ id: 'l2', memberUsername: 'N002', borrowerName: 'عضو N002', borrowerType: 'member', principal: 100, profit: 20, installments: 10, paidInstallments: 0, disbursedAt: '2026-10-01', notes: '' }],
  installmentReceipts: [{ id: 'r2', loanId: 'l2', installmentNo: 1, amount: 12, date: '2026-11-01', trackingNumber: null, notes: '' }],
  accounts: [{ username: 'N001', passwordHash: 'OLD-HASH' }],
});

function setup() {
  const clock = { now: Date.parse('2026-12-23T10:00:00Z') };
  const RealDate = Date;
  const hashes = Object.fromEntries(Object.entries(PASSWORDS).map(([u, p]) => [u, bcrypt.hashSync(p, 4)]));
  const db: any = { data: fundData(), revision: 204, mustChange: { N003: true }, signing: null, publicKey: '', log: [] };

  const users = () =>
    Object.keys(PASSWORDS).map((u) => ({
      username: u, role: u === 'ADMIN' ? 'accountant' : 'member', memberCode: u === 'ADMIN' ? '' : u, mustChange: !!db.mustChange[u],
      salt: hashes[u].slice(0, 29), verifier: createHash('sha256').update(hashes[u]).digest('hex'),
    }));
  const fingerprint = () => createHash('md5').update(`${db.revision}${JSON.stringify(users())}`).digest('hex');
  const rpc = async (name: string, args: any) => {
    if (name === 'fund_standby_config') return { data: { cronSecret: 'cron', signingKey: db.signing } };
    if (name === 'fund_standby_set_key') {
      db.signing = JSON.parse(JSON.stringify(args.p_private));
      db.publicKey = args.p_public;
      return { data: db.signing };
    }
    if (name === 'fund_standby_fingerprint') return { data: fingerprint() };
    if (name === 'fund_standby_export') {
      const { accounts, ...data } = db.data;
      void accounts;
      return { data: JSON.parse(JSON.stringify({ fingerprint: fingerprint(), revision: db.revision, data, users: users() })) };
    }
    db.log.push(args);
    if (args.p_error) console.log('push error:', args.p_error);
    return { data: null };
  };

  // ——— Cloudflare ———
  const sqlite = new DatabaseSync(':memory:');
  const sql = {
    exec(q: string, ...p: any[]) {
      const st = sqlite.prepare(q);
      const args = p.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x));
      const rows = /^\s*select/i.test(q) ? st.all(...args) : (st.run(...args), []);
      return { toArray: () => rows as any[] };
    },
  };
  const env: any = { STORE_KEY: Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64'), get PUSH_PUBLIC_KEY() { return db.publicKey; } };
  const store = new StandbyStore({ storage: { sql } } as any, env);
  env.STORE = { idFromName: (n: string) => n, get: () => store };
  const net = { primary: 'down' as 'down' | number, standby: true, ip: '1.1.1.1', sent: [] as string[] };
  const fetchFake = async (url: string, init: any = {}) => {
    if (init.body) net.sent.push(typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body));
    if (!String(url).startsWith('https://sandogh-standby.')) {
      if (net.primary === 'down') throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify({ error: 'x' }), { status: net.primary });
    }
    if (!net.standby) throw new TypeError('Failed to fetch');
    return worker.fetch(new Request(url, { method: init.method, body: init.body, headers: { ...init.headers, 'cf-connecting-ip': net.ip } }), env);
  };

  // ——— تابع سرور اصلی ———
  const source = readFileSync('supabase/functions/standby-push/index.ts', 'utf8').replace(/^import .*$/m, '');
  let handler: any;
  const FakeDate = class extends RealDate {
    constructor(...a: any[]) {
      super(...((a.length ? a : [clock.now]) as [number]));
    }
    static now() {
      return clock.now++; // زمان مثل دنیای واقعی جلو می‌رود
    }
  };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, {
    exports: {}, Deno: { env: { get: () => 'x' }, serve: (h: any) => (handler = h) }, createClient: () => ({ rpc }), fetch: fetchFake,
    crypto: webcrypto, TextEncoder, TextDecoder, Response, AbortSignal, btoa, Date: FakeDate, Uint8Array, JSON, console,
  });

  const g = globalThis as any;
  g.Date = FakeDate;
  g.fetch = fetchFake;
  const push = async (secret = 'cron') => {
    clock.now += 1000;
    const res = await handler(new Request('https://x/', { method: 'POST', headers: { 'x-standby-secret': secret } }));
    return { status: res.status, ...(await res.json()) };
  };
  return { db, net, clock, push, sqlite, env, hashes, fetchFake };
}

test('memberView در standby-push با sync-v2 یکی است', () => {
  const cut = (f: string) => /function memberView[\s\S]*?\n}\n/.exec(readFileSync(f, 'utf8'))?.[0];
  assert.ok(cut('supabase/functions/sync-v2/index.ts'));
  assert.equal(cut('supabase/functions/standby-push/index.ts'), cut('supabase/functions/sync-v2/index.ts'));
});

test('هش bcrypt برنامه با هش پایگاه داده یکی است', async () => {
  // خروجی واقعی crypt() در Postgres
  assert.equal(await bcrypt.hash('482913', '$2a$10$abcdefghijklmnopqrstuu'), '$2a$10$abcdefghijklmnopqrstuupF1iph6T7.Xg9.Oyul1OPxuJH3R3SEe');
});

test('نسخه می‌رسد؛ بی‌تغییر دوباره فرستاده نمی‌شود؛ تغییر و روز تازه فرستاده می‌شود', async () => {
  const t = setup();
  assert.equal((await t.push('wrong')).status, 401);
  assert.deepEqual(await t.push(), { status: 200, ok: true, full: true });
  assert.deepEqual(await t.push(), { status: 200, ok: true, full: false });
  t.db.revision = 205;
  assert.equal((await t.push()).full, true);
  t.clock.now += 24 * 3600_000;
  assert.equal((await t.push()).full, true, 'پشتیبان روز بعد، بدون تغییر داده');
  assert.equal((await standbyHealth())?.backups, 2);
  assert.ok(t.db.log.every((l: any) => l.p_ok && !l.p_error));
});

test('هر کاربر با رمز خودش فقط دادهٔ خودش را می‌بیند', async () => {
  const t = setup();
  await t.push();
  const n2 = await standbyLogin('n002', PASSWORDS.N002);
  assert.ok(n2.ok);
  const d = n2.value.data as any;
  assert.deepEqual([n2.value.role, d.members.length, d.members[0].id, d.loans.length, d.installmentReceipts.length], ['member', 1, 'm2', 1, 1]);
  assert.ok(!JSON.stringify(d).includes('N001'));
  assert.ok(!JSON.stringify(d).includes('SECRET-TOKEN'), 'توکن بله به عضو نمی‌رسد');
  const n1 = await standbyLogin('N001', PASSWORDS.N001);
  assert.ok(n1.ok && (n1.value.data as any).loans.length === 0);
  const admin = await standbyLogin('ADMIN', PASSWORDS.ADMIN);
  assert.ok(admin.ok && (admin.value.data as any).members.length === 3 && (admin.value.data as any).accounts.length === 0);

  assert.deepEqual(await standbyLogin('N002', PASSWORDS.N001), { ok: false, error: 'invalid' });
  assert.deepEqual(await standbyLogin('N999', '123456'), { ok: false, error: 'invalid' });
  assert.deepEqual(await standbyLogin('N003', PASSWORDS.N003), { ok: false, error: 'must-change' });
  for (const [u, p] of Object.entries(PASSWORDS)) assert.ok(!t.net.sent.some((s) => s.includes(p) || s.includes('OLD-HASH')), `رمز ${u} فرستاده نشد`);
});

test('رمز عوض‌شده روی سرور یدک هم عوض می‌شود', async () => {
  const t = setup();
  await t.push();
  t.hashes.N001 = bcrypt.hashSync('999888', 4);
  await t.push();
  assert.equal((await standbyLogin('N001', PASSWORDS.N001)).ok, false);
  assert.equal((await standbyLogin('N001', '999888')).ok, true);
});

test('حدس زدن رمز قفل می‌شود؛ حتی با درخواست هم‌زمان', async () => {
  const t = setup();
  await t.push();
  const cred = await standbyCredential('N001', PASSWORDS.N001);
  assert.ok(cred.ok);
  const wrong = await Promise.all(
    Array.from({ length: 12 }, () => t.fetchFake('https://sandogh-standby.x/login', { method: 'POST', body: JSON.stringify({ username: 'N001', hash: 'x' }) }).then((r: Response) => r.status)),
  );
  assert.equal(wrong.filter((s) => s === 401).length, 5);
  assert.deepEqual(await standbyLogin('N001', PASSWORDS.N001), { ok: false, error: 'locked' });
  assert.equal((await standbyLogin('N002', PASSWORDS.N002)).ok, true, 'بقیه قفل نمی‌شوند');
  t.clock.now += 16 * 60_000;
  assert.equal((await standbyLogin('N001', PASSWORDS.N001)).ok, true);
});

test('پشتیبان: فقط حسابدار، و بعد از بازیابی همان داده', async () => {
  const t = setup();
  await t.push();
  const member = await standbyCredential('N001', PASSWORDS.N001);
  assert.ok(member.ok);
  assert.deepEqual(await standbyBackups(member.value), { ok: false, error: 'forbidden' });
  assert.deepEqual(await standbyBackup(member.value, '2026-12-23'), { ok: false, error: 'forbidden' });
  const cred = await standbyCredential('ADMIN', PASSWORDS.ADMIN);
  assert.ok(cred.ok);
  const list = await standbyBackups(cred.value);
  assert.ok(list.ok);
  assert.deepEqual(list.value.map((r) => [r.day, r.revision]), [['2026-12-23', 204]]);
  const file = await standbyBackup(cred.value, '2026-12-23');
  assert.ok(file.ok);
  const parsed = parseBackup(file.value);
  assert.ok(parsed.ok);
  assert.deepEqual([parsed.data.members.length, parsed.data.loans.length, parsed.data.installmentReceipts.length, parsed.data.settings.announcedAccountBalance], [3, 1, 1, -2_120_610_000]);
  assert.equal(parsed.data.settings.baleBotToken, 'SECRET-TOKEN');
});

test('نگهداری: ۳۰ روز اخیر و آخرین نسخهٔ هر ماه', async () => {
  const t = setup();
  for (let i = 0; i < 100; i++) {
    await t.push();
    t.clock.now += 24 * 3600_000;
  }
  const days = t.sqlite.prepare('select day from backups order by day').all().map((r: any) => r.day);
  assert.deepEqual(days.slice(0, 3), ['2026-12-31', '2027-01-31', '2027-02-28']);
  assert.equal(days.length, 2 + 32);
});

test('پیام جعلی، تکراری یا بی‌کلید پذیرفته نمی‌شود و داده رمزدار است', async () => {
  const t = setup();
  await t.push();
  const last = t.net.sent.at(-1)!;
  const post = (body: string, sig: string) => t.fetchFake('https://sandogh-standby.x/push', { method: 'POST', body, headers: { 'x-signature': sig } }).then((r: Response) => r.status);
  assert.equal(await post(last, 'AAAA'), 401);
  const key = await webcrypto.subtle.importKey('jwk', t.db.signing, 'Ed25519', false, ['sign']);
  const sig = Buffer.from(await webcrypto.subtle.sign('Ed25519', key, new TextEncoder().encode(last))).toString('base64');
  assert.equal(await post(last, sig), 409, 'پیام تکراری');
  assert.equal(await post(last.replace('204', '999'), sig), 401, 'دست‌کاری‌شده');
  const raw = t.sqlite.prepare('select box from boxes').all().map((r: any) => Buffer.from(r.box).toString('latin1')).join();
  assert.ok(!raw.includes('members') && !raw.includes('SECRET'));
  t.env.STORE_KEY = '';
  assert.deepEqual(await standbyLogin('N001', PASSWORDS.N001), { ok: false, error: 'not-ready' });
});

test('فقط قطعی واقعی سرور اصلی به سرور یدک می‌رود؛ رمز اشتباه نه', async () => {
  const t = setup();
  const reason = async (s: 'down' | number) => {
    t.net.primary = s;
    const r = await passwordSignIn('https://main.example', 'N001', 'x');
    return r.ok ? 'ok' : r.error;
  };
  assert.deepEqual([await reason('down'), await reason(500), await reason(540), await reason(400), await reason(422), await reason(429)], ['network', 'server', 'server', 'invalid', 'invalid', 'limited']);
  t.net.standby = false;
  assert.deepEqual(await standbyLogin('N001', PASSWORDS.N001), { ok: false, error: 'network' });
});

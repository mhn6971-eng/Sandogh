/**
 * سرور یدک صندوق (Cloudflare) — فقط‌خواندنی.
 * - /push: نسخهٔ تازه از سرور اصلی (تابع standby-push)، فقط با امضای درست پذیرفته می‌شود.
 * - /salt و /login: ورود هنگام قطعی سرور اصلی. رمز فرستاده نمی‌شود؛ گوشی هش bcrypt را خودش حساب می‌کند.
 * - /backups و /backup: پشتیبان‌های روزانه، فقط برای حسابدار.
 * همه چیز با کلید STORE_KEY رمز می‌شود؛ این کلید هنگام انتشار ساخته می‌شود و فقط داخل Cloudflare است.
 */

interface Sql {
  exec(query: string, ...params: unknown[]): { toArray(): Record<string, unknown>[] };
}
interface State {
  storage: { sql: Sql; transactionSync?<T>(fn: () => T): T };
}
interface Env {
  STORE_KEY?: string;
  PUSH_PUBLIC_KEY: string;
  STORE: { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

const MAX_BODY = 7 * 1024 * 1024;
const KEEP_DAYS = 30;
const KEEP_MONTHS = 24;
const USER_TRIES = 5;
const IP_TRIES = 30;
const MINUTE = 60_000;

const enc = new TextEncoder();
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

/** روز به وقت تهران (UTC+3:30) */
const tehranDay = (ms: number) => new Date(ms + 210 * MINUTE).toISOString().slice(0, 10);

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface UserBox {
  role: string;
  mustChange: boolean;
  salt: string;
  verifier: string;
  view: string;
}

/** همهٔ داده‌ها در یک Durable Object با SQLite؛ خواندن و نوشتن همیشه یکدست است */
export class StandbyStore {
  private sql: Sql;
  private key: Promise<CryptoKey> | null = null;

  constructor(private state: State, private env: Env) {
    this.sql = state.storage.sql;
    this.sql.exec('create table if not exists meta (k text primary key, v text not null)');
    this.sql.exec('create table if not exists boxes (k text primary key, box blob not null)');
    this.sql.exec('create table if not exists backups (day text primary key, revision integer not null, at integer not null, size integer not null, box blob not null)');
    this.sql.exec('create table if not exists fails (k text primary key, n integer not null, until integer not null, at integer not null)');
  }

  private meta(k: string): string {
    return String(this.sql.exec('select v from meta where k = ?', k).toArray()[0]?.v ?? '');
  }
  private setMeta(k: string, v: string) {
    this.sql.exec('insert into meta (k, v) values (?, ?) on conflict (k) do update set v = excluded.v', k, v);
  }

  private aes(): Promise<CryptoKey> {
    this.key ??= crypto.subtle.importKey('raw', fromB64(String(this.env.STORE_KEY).trim()), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return this.key;
  }
  private async seal(name: string, text: string): Promise<ArrayBuffer> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, await this.aes(), enc.encode(text));
    const out = new Uint8Array(12 + body.byteLength);
    out.set(iv);
    out.set(new Uint8Array(body), 12);
    return out.buffer;
  }
  private async open(name: string, box: unknown): Promise<string> {
    const bytes = new Uint8Array(box as ArrayBuffer);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(name) }, await this.aes(), bytes.slice(12));
    return new TextDecoder().decode(plain);
  }
  private async read(name: string): Promise<string | null> {
    const row = this.sql.exec('select box from boxes where k = ?', name).toArray()[0];
    return row ? this.open(name, row.box) : null;
  }

  // ——— نسخهٔ تازه از سرور اصلی ———
  private async push(req: Request): Promise<Response> {
    const body = await req.arrayBuffer();
    if (body.byteLength > MAX_BODY) return json({ ok: false, error: 'too-large' }, 413);
    const key = await crypto.subtle.importKey('raw', fromB64(this.env.PUSH_PUBLIC_KEY), 'Ed25519', false, ['verify']);
    let signed = false;
    try {
      signed = await crypto.subtle.verify('Ed25519', key, fromB64(req.headers.get('x-signature') ?? ''), body);
    } catch {
      signed = false;
    }
    if (!signed) return json({ ok: false, error: 'signature' }, 401);

    const m = JSON.parse(new TextDecoder().decode(body));
    const now = Date.now();
    // پیام قدیمی یا تکراری پذیرفته نمی‌شود
    if (!(Math.abs(now - m.ts) < 5 * MINUTE) || m.ts <= Number(this.meta('ts') || 0)) return json({ ok: false, error: 'stale' }, 409);
    const today = tehranDay(now);

    if (m.kind === 'ping') {
      this.setMeta('ts', String(m.ts));
      const current = m.fingerprint === this.meta('fingerprint');
      if (current) this.setMeta('checkedAt', String(now));
      const hasToday = this.sql.exec('select 1 as x from backups where day = ?', today).toArray().length > 0;
      return json({ ok: true, need: !current || !hasToday });
    }
    if (m.kind !== 'full' || !Array.isArray(m.users) || m.users.length === 0 || typeof m.backup !== 'string') return json({ ok: false, error: 'bad' }, 400);

    // اول همه چیز رمز می‌شود، بعد یک‌جا ذخیره؛ نسخهٔ نیمه‌کاره نمی‌ماند
    const boxes: [string, ArrayBuffer][] = [];
    for (const [name, view] of Object.entries(m.views)) boxes.push([`view:${name}`, await this.seal(`view:${name}`, JSON.stringify(view))]);
    for (const u of m.users) {
      const box: UserBox = { role: u.role, mustChange: u.mustChange, salt: u.salt, verifier: u.verifier, view: `view:${u.view}` };
      boxes.push([`user:${u.username}`, await this.seal(`user:${u.username}`, JSON.stringify(box))]);
    }
    const backupBox = await this.seal(`backup:${today}`, m.backup);

    const write = () => {
      this.sql.exec('delete from boxes');
      for (const [k, box] of boxes) this.sql.exec('insert into boxes (k, box) values (?, ?)', k, box);
      this.sql.exec(
        'insert into backups (day, revision, at, size, box) values (?, ?, ?, ?, ?) on conflict (day) do update set revision = excluded.revision, at = excluded.at, size = excluded.size, box = excluded.box',
        today, m.revision, now, m.backup.length, backupBox,
      );
      this.setMeta('ts', String(m.ts));
      this.setMeta('fingerprint', m.fingerprint);
      this.setMeta('revision', String(m.revision));
      this.setMeta('checkedAt', String(now));
      this.prune(now);
    };
    if (this.state.storage.transactionSync) this.state.storage.transactionSync(write);
    else write();

    const saved = this.sql.exec('select box from backups where day = ?', today).toArray()[0];
    return json({
      ok: true,
      day: today,
      revision: m.revision,
      users: m.users.length,
      backups: Number(this.sql.exec('select count(*) as n from backups').toArray()[0].n),
      backupSha: await sha256(await this.open(`backup:${today}`, saved.box)),
    });
  }

  /** ۳۰ روز اخیر + آخرین نسخهٔ هر ماه تا ۲۴ ماه */
  private prune(now: number) {
    const recent = tehranDay(now - KEEP_DAYS * 1440 * MINUTE);
    const oldest = tehranDay(now - KEEP_MONTHS * 31 * 1440 * MINUTE);
    this.sql.exec(
      'delete from backups where day < ? or (day < ? and day not in (select max(day) from backups group by substr(day, 1, 7)))',
      oldest, recent,
    );
    this.sql.exec('delete from fails where at < ?', now - 1440 * MINUTE);
  }

  // ——— ورود ———
  private lockedUntil(k: string): number {
    return Number(this.sql.exec('select until from fails where k = ?', k).toArray()[0]?.until ?? 0);
  }
  private fail(k: string, tries: number, now: number) {
    const n = Number(this.sql.exec('select n from fails where k = ?', k).toArray()[0]?.n ?? 0) + 1;
    // بعد از هر چند تلاش نادرست: ۱۵ دقیقه، بعد ۳۰، ۶۰ و حداکثر ۱۲۰ دقیقه قفل
    const until = n % tries === 0 ? now + Math.min(120, 15 * 2 ** (n / tries - 1)) * MINUTE : 0;
    this.sql.exec('insert into fails (k, n, until, at) values (?, ?, ?, ?) on conflict (k) do update set n = excluded.n, until = excluded.until, at = excluded.at', k, n, until, now);
  }

  private async authed(input: Record<string, unknown>, ip: string): Promise<UserBox | Response> {
    const username = String(input.username ?? '').trim().toUpperCase().slice(0, 40);
    const now = Date.now();
    const userKey = `u:${username}`;
    const ipKey = `ip:${ip}`;
    if (this.lockedUntil(userKey) > now || this.lockedUntil(ipKey) > now) return json({ ok: false, error: 'locked' }, 429);
    // پیش از هر await ثبت می‌شود تا درخواست‌های هم‌زمان از سقف رد نشوند
    this.fail(userKey, USER_TRIES, now);
    this.fail(ipKey, IP_TRIES, now);
    const raw = await this.read(`user:${username}`);
    const user = raw ? (JSON.parse(raw) as UserBox) : null;
    const given = await sha256(String(input.hash ?? ''));
    if (!user || !sameText(given, user.verifier)) return json({ ok: false, error: 'invalid' }, 401);
    this.sql.exec('delete from fails where k = ?', userKey);
    this.sql.exec('update fails set n = n - 1, until = 0 where k = ?', ipKey);
    if (user.mustChange) return json({ ok: false, error: 'must-change' }, 403);
    return user;
  }

  private async salt(input: Record<string, unknown>): Promise<Response> {
    const username = String(input.username ?? '').trim().toUpperCase().slice(0, 40);
    const raw = await this.read(`user:${username}`);
    if (raw) return json({ ok: true, salt: (JSON.parse(raw) as UserBox).salt });
    // نام ناشناس هم پاسخ عادی می‌گیرد تا فهرست کاربران لو نرود
    const fake = await sha256(`${this.env.STORE_KEY}|${username}`);
    return json({ ok: true, salt: `$2a$10$${fake.slice(0, 21)}e` });
  }

  async fetch(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (!this.env.STORE_KEY) return json({ ok: false, error: 'not-ready' }, 503);
    if (req.method === 'GET' && pathname === '/health') {
      const b = this.sql.exec('select count(*) as n, max(day) as last from backups').toArray()[0];
      return json({ ok: true, ready: this.meta('fingerprint') !== '', checkedAt: Number(this.meta('checkedAt')) || null, backups: Number(b.n), lastBackup: b.last ?? null });
    }
    if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
    if (pathname === '/push') return this.push(req);

    const text = await req.text();
    if (text.length > 2000) return json({ ok: false, error: 'too-large' }, 413);
    let input: Record<string, unknown>;
    try {
      input = JSON.parse(text);
      if (!input || typeof input !== 'object') throw new Error();
    } catch {
      return json({ ok: false, error: 'bad-json' }, 400);
    }
    if (this.meta('fingerprint') === '') return json({ ok: false, error: 'not-ready' }, 503);
    if (pathname === '/salt') return this.salt(input);
    if (pathname !== '/login' && pathname !== '/backups' && pathname !== '/backup') return json({ ok: false, error: 'not-found' }, 404);

    const user = await this.authed(input, req.headers.get('cf-connecting-ip') ?? '');
    if (user instanceof Response) return user;
    if (pathname === '/login') {
      const view = await this.read(user.view);
      if (!view) return json({ ok: false, error: 'not-ready' }, 503);
      return json({ ok: true, role: user.role, revision: Number(this.meta('revision')), checkedAt: Number(this.meta('checkedAt')), data: JSON.parse(view) });
    }
    if (user.role !== 'accountant') return json({ ok: false, error: 'forbidden' }, 403);
    if (pathname === '/backups') return json({ ok: true, rows: this.sql.exec('select day, revision, at, size from backups order by day desc').toArray() });
    const day = String(input.day ?? '');
    const row = this.sql.exec('select box from backups where day = ?', day).toArray()[0];
    if (!row) return json({ ok: false, error: 'not-found' }, 404);
    return json({ ok: true, day, backup: await this.open(`backup:${day}`, row.box) });
  }
}

const worker = {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Max-Age': '86400' } });
    try {
      return await env.STORE.get(env.STORE.idFromName('fund')).fetch(req);
    } catch {
      return json({ ok: false, error: 'server' }, 500);
    }
  },
};
export default worker;

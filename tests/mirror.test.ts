import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { currentSiteIndex, failoverIfUnreachable, fallbackOrder, SITE_ADDRESSES } from '../src/shared/domain/mirror';

// شناسایی آدرس فعلی
assert.equal(currentSiteIndex('https://mhn6971-eng.github.io/Sandogh/shazendehdaran'), 0, 'primary path');
assert.equal(currentSiteIndex('https://sandogh-backup.mhn6971.workers.dev/some/page'), 1, 'backup origin');
assert.equal(currentSiteIndex('https://superlative-pegasus-458f72.netlify.app/balance'), 2, 'second backup origin');
assert.equal(currentSiteIndex('http://localhost:8081/'), -1, 'dev/local is not a mirror');
assert.equal(currentSiteIndex('not a url'), -1, 'invalid href');

// ترتیب امتحان آدرس‌های بعدی: اصلی، Cloudflare، Netlify
assert.deepEqual(fallbackOrder(0), [1, 2]);
assert.deepEqual(fallbackOrder(1), [0, 2]);
assert.deepEqual(fallbackOrder(2), [0, 1]);

/** وضعیت هر سایت: سالم، قطع، معلق (هیچ پاسخی نمی‌دهد)، یا کد خطا */
type State = 'up' | 'down' | 'hang' | number;

type FakeRequest = { url: string; method: string; mode: string; signal?: AbortSignal };

/** یک مرورگر کوچک: صفحهٔ باز روی یکی از سایت‌ها + همان sw.js واقعی + شبکهٔ ساختگی */
function browser(at: number, states: State[], sw: 'none' | 'old' | 'current') {
  const page = SITE_ADDRESSES[at];
  const origins = SITE_ADDRESSES.map((a) => new URL(a).origin);
  const network = (input: string | FakeRequest): Promise<Response> => {
    const req = typeof input === 'string' ? { url: input, method: 'GET', mode: 'cors' } as FakeRequest : input;
    const state = states[origins.indexOf(new URL(req.url).origin)];
    if (state === 'down') return Promise.reject(new TypeError('Failed to fetch'));
    if (state === 'hang') return new Promise((_, reject) => req.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const cross = new URL(req.url).origin !== origins[at];
    // پاسخ no-cors از سایت دیگر: opaque با وضعیت ۰
    if (cross && req.mode === 'no-cors') return Promise.resolve({ type: 'opaque', ok: false, status: 0 } as Response);
    const html = `<script src="${new URL(page).pathname}_expo/static/js/entry-abc.js"></script>`;
    return Promise.resolve(new Response(state === 'up' ? html : 'error', { status: state === 'up' ? 200 : state }));
  };

  const store = new Map<string, Response>();
  const key = (r: string | FakeRequest) => (typeof r === 'string' ? r : r.url);
  const cache = {
    put: async (r: string | FakeRequest, res: Response) => void store.set(key(r), res),
    add: async (r: string) => void store.set(r, await network(r)),
    match: async (r: string | FakeRequest, o?: { ignoreSearch?: boolean }) => {
      const cut = (u: string) => (o?.ignoreSearch ? u.split('?')[0] : u);
      for (const [k, v] of store) if (cut(k) === cut(key(r))) return v.clone();
      return undefined;
    },
  };
  type Handler = (e: { request?: FakeRequest; respondWith?: (p: Promise<Response>) => void; waitUntil?: (p: Promise<unknown>) => void }) => void;
  const handlers: Record<string, Handler> = {};
  if (sw === 'current') {
    vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
      self: { location: { origin: origins[at] }, registration: { scope: page }, addEventListener: (t: string, h: Handler) => void (handlers[t] = h) },
      caches: { open: async () => cache, keys: async () => [] },
      fetch: network,
      Response,
      URL,
      // مهلت ۵ ثانیه‌ای در آزمون کوتاه می‌شود
      setTimeout: (f: () => void) => setTimeout(f, 20),
      clearTimeout,
    });
  }
  const request = (url: string, init: { mode?: string; signal?: AbortSignal } = {}): Promise<Response> => {
    const req: FakeRequest = { url, method: 'GET', mode: init.mode ?? 'cors', signal: init.signal };
    let answer: Promise<Response> | undefined;
    if (sw === 'old' && new URL(url).origin === origins[at]) {
      // نسخهٔ قبلی sw.js که هنوز روی بعضی دستگاه‌ها هست: قطعی را با پاسخ 503 می‌پوشاند
      answer = network(req).catch(() => new Response('آفلاین', { status: 503 }));
    }
    handlers.fetch?.({ request: req, respondWith: (p) => (answer = p) });
    return answer ?? network(req);
  };
  return {
    states,
    request,
    install: async () => {
      let done: Promise<unknown> = Promise.resolve();
      handlers.install({ waitUntil: (p) => (done = p) });
      await done;
    },
    /** برنامه باز می‌شود؛ نتیجه = آدرسی که به آن رفت، یا null اگر ماند */
    open: async (): Promise<string | null> => {
      const g = globalThis as unknown as { fetch: unknown; location: unknown; setTimeout: unknown };
      const saved = { fetch: g.fetch, location: g.location, setTimeout: g.setTimeout };
      const realTimeout = setTimeout;
      const session = new Map<string, string>();
      let went: string | null = null;
      g.fetch = request;
      g.location = { href: page };
      g.setTimeout = (f: () => void) => realTimeout(f, 20);
      try {
        await failoverIfUnreachable({ getItem: (k) => session.get(k) ?? null, setItem: (k, v) => void session.set(k, v) }, (href) => (went = href));
      } finally {
        Object.assign(g, saved);
      }
      return went;
    },
  };
}

async function main() {
  const [primary, cloudflare, netlify] = SITE_ADDRESSES;
  for (const sw of ['none', 'old', 'current'] as const) {
    const open = (at: number, ...states: State[]) => browser(at, states, sw).open();
    assert.equal(await open(0, 'up', 'up', 'up'), null, `${sw}: سایت اصلی سالم است و همان‌جا می‌ماند`);
    assert.equal(await open(0, 'down', 'up', 'up'), cloudflare, `${sw}: اصلی قطع ← Cloudflare`);
    assert.equal(await open(0, 'hang', 'up', 'up'), cloudflare, `${sw}: اصلی معلق ← Cloudflare`);
    assert.equal(await open(0, 404, 'up', 'up'), cloudflare, `${sw}: اصلی خطا می‌دهد ← Cloudflare`);
    assert.equal(await open(0, 'down', 'down', 'up'), netlify, `${sw}: هر دو قطع ← Netlify`);
    assert.equal(await open(0, 'down', 'down', 'down'), null, `${sw}: بدون اینترنت جابه‌جا نمی‌شود`);
    assert.equal(await open(1, 'up', 'down', 'up'), primary, `${sw}: Cloudflare قطع ← اصلی`);
    assert.equal(await open(1, 'down', 'up', 'up'), null, `${sw}: روی پشتیبان سالم می‌ماند (بدون رفت‌وبرگشت)`);
  }
  console.log('✓ جابه‌جایی خودکار');

  // بعد از فقط یک بار باز شدن، برنامه با سایت قطع‌شده هم بالا می‌آید تا بتواند جابه‌جا شود
  for (const state of ['down', 'hang', 404, 500] as State[]) {
    const b = browser(0, ['up', 'up', 'up'], 'current');
    await b.install();
    b.states[0] = state;
    const doc = await b.request(primary, { mode: 'navigate' });
    assert.equal(doc.status, 200, `صفحه از کش می‌آید (${state})`);
    assert.match(await doc.text(), /entry-abc/);
    assert.equal((await b.request(`${primary}_expo/static/js/entry-abc.js`)).status, 200, `اسکریپت از کش می‌آید (${state})`);
    assert.equal((await b.request(`${primary}?_v=1`, { mode: 'navigate' })).status, 200, `آدرس با پارامتر (${state})`);
    assert.equal(await b.open(), cloudflare, `و به پشتیبان می‌رود (${state})`);
  }
  console.log('✓ باز شدن از کش هنگام قطعی');
  console.log('mirror tests passed ✓');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

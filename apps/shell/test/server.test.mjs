// Shell server: session, tenant isolation, authorization of module APIs and provider failures, over real HTTP.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from 'node:net';
import { after, before, test } from 'node:test';
import { createRateLimit, createShellServer } from '../server/app.mjs';
import { createMemoryStore } from '../server/module-store.mjs';
import { createModuleService } from '../server/modules.mjs';
import { Unavailable, brandingProvider, fixturesProvider } from '../server/providers.mjs';
import { fixturesReference, httpReference, referenceRoute } from '../server/reference.mjs';
import { createSessionStore } from '../server/sessions.mjs';

const root = mkdtempSync(join(tmpdir(), 'gi-shell-'));
const themes = join(root, 'themes');
const dist = join(root, 'dist');
// Minimal theme tree with the layout of @gi/tokens: two tenants with their own marker file.
mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'index.html'), '<!doctype html>app');
writeFileSync(join(root, 'secret.txt'), 'outside');
const index = {};
for (const t of ['fixture-teal', 'fixture-sun']) {
  mkdirSync(join(themes, t, 'r1'), { recursive: true });
  writeFileSync(join(themes, t, 'r1', 'manifest.json'), JSON.stringify({ tenantId: t }));
  writeFileSync(join(themes, t, 'r1', 'base.css'), `/* ${t} */`);
  index[t] = { manifest: `themes/${t}/r1/manifest.json` };
}
writeFileSync(join(themes, 'index.json'), JSON.stringify(index));

let clock = Date.now();
const password = 'test-only-password';
const provider = fixturesProvider({ themesDir: themes, password });
const modules = createModuleService({ store: createMemoryStore({ switches: { tenants: { 'fixture-empty': { countries: false } } } }) });
const sessions = createSessionStore({ idleSeconds: 100, now: () => clock, onExpire: (s) => void provider.signOut(s.credential) });
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
let server;
let base;
before(async () => {
  server = createShellServer({ provider, reference: fixturesReference(), distDir: dist, modules, sessions, rateLimit: createRateLimit({ max: 3 }), ipLimit: createRateLimit({ max: 1000 }), log: () => {} });
  base = await listen(server);
});
after(() => { server.closeAllConnections(); server.close(); rmSync(root, { recursive: true, force: true }); });

const call = (path, { cookie, method = 'GET', body, headers = {}, at = base } = {}) => fetch(`${at}${path}`, {
  method, headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
  ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
});
async function signIn(email = 'admin@gi.example', at = base) {
  const r = await call('/api/shell/login', { method: 'POST', body: { email, password }, at });
  assert.equal(r.status, 200);
  const set = r.headers.get('set-cookie');
  assert.match(set, /HttpOnly/);
  assert.match(set, /SameSite=Strict/);
  const cookie = set.split(';')[0];
  const context = await (await call('/api/shell/context', { cookie, at })).json();
  return { cookie, context };
}
const countries = (s, query = '', contextId = s.context.contextId) => call(`/api/modules/countries/v1/countries${query}`, { cookie: s.cookie, headers: { 'x-gi-context': contextId } });

test('[RF-1] sign-in gives an opaque HttpOnly session and the page never receives a provider token', async () => {
  const { cookie, context } = await signIn();
  assert.match(cookie, /^gi_shell=[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(Object.keys(context).sort(), ['contextId', 'expiresAt', 'modules', 'sources', 'superadmin', 'tenant', 'tenants', 'user']);
  assert.equal(context.tenant.tenantId, 'fixture-teal');
  assert.deepEqual(context.tenants.map((t) => t.tenantId), ['fixture-teal', 'fixture-sun', 'fixture-empty']);
  assert.deepEqual(context.modules, ['countries']);
});

test('[RF-4] protected operations without a session are refused', async () => {
  for (const path of ['/api/shell/context', '/api/shell/themes/fixture-teal/active', '/api/modules/countries/v1/countries']) {
    assert.equal((await call(path)).status, 401, path);
    assert.equal((await call(path, { cookie: `gi_shell=${'A'.repeat(43)}` })).status, 401, path);
  }
});

test('[RF-2] sign-out ends the session: the same cookie stops working', async () => {
  const s = await signIn();
  assert.equal((await countries(s)).status, 200);
  assert.equal((await call('/api/shell/logout', { method: 'POST', body: {}, cookie: s.cookie })).status, 200);
  assert.equal((await countries(s)).status, 401);
  assert.equal((await call('/api/shell/context', { cookie: s.cookie })).status, 401);
});

test('[RF-3] an idle session expires; asking with peek does not keep it alive', async () => {
  const s = await signIn();
  clock += 90_000;
  assert.equal((await call('/api/shell/context', { cookie: s.cookie, headers: { 'x-gi-peek': '1' } })).status, 200);
  clock += 20_000;
  assert.equal((await countries(s)).status, 401);
});

test('[RF-4][RF-5] isolation: a tenant sees only its own theme, and a stale context gets no data', async () => {
  const s = await signIn();
  assert.equal(await (await call('/api/shell/themes/fixture-teal/r1/base.css', { cookie: s.cookie })).text(), '/* fixture-teal */');
  assert.equal((await call('/api/shell/themes/fixture-sun/r1/base.css', { cookie: s.cookie })).status, 403, 'member of sun, but it is not the active tenant');
  const switched = await (await call('/api/shell/tenant', { method: 'POST', body: { tenantId: 'fixture-sun' }, cookie: s.cookie })).json();
  assert.notEqual(switched.contextId, s.context.contextId);
  assert.equal((await countries(s)).status, 409, 'old context');
  assert.equal((await countries(s, '', switched.contextId)).status, 200);
  assert.equal((await call('/api/shell/themes/fixture-teal/active', { cookie: s.cookie })).status, 403);
});

test('[RF-4] a tenant of others cannot be selected', async () => {
  const s = await signIn('viewer@sun.example');
  for (const tenantId of ['fixture-teal', 'fixture-empty', '../x', 7]) {
    assert.equal((await call('/api/shell/tenant', { method: 'POST', body: { tenantId }, cookie: s.cookie })).status, 403, String(tenantId));
  }
  assert.equal((await call('/api/shell/themes/fixture-teal/active', { cookie: s.cookie })).status, 403);
});

test('[RF-4] a module not available for the tenant is refused by the server', async () => {
  const s = await signIn();
  const empty = await (await call('/api/shell/tenant', { method: 'POST', body: { tenantId: 'fixture-empty' }, cookie: s.cookie })).json();
  assert.deepEqual(empty.modules, []);
  assert.equal((await countries(s, '', empty.contextId)).status, 403);
});

test('[RF-4] a revoked membership stops at once', async () => {
  const s = await signIn('viewer@sun.example');
  const kept = provider.memberships.get('viewer@sun.example');
  provider.memberships.set('viewer@sun.example', {});
  try {
    assert.equal((await countries(s)).status, 403);
  } finally { provider.memberships.set('viewer@sun.example', kept); }
});

test('module API: only the read-only allowlist', async () => {
  const s = await signIn();
  const h = { 'x-gi-context': s.context.contextId };
  for (const path of ['/v1/users', '/v1/countries/x', '/v1/countries?debug=1', '/v1/countries?status=active&status=all']) {
    assert.equal((await call(`/api/modules/countries${path}`, { cookie: s.cookie, headers: h })).status, 404, path);
  }
  assert.equal((await call('/api/modules/countries/v1/countries', { method: 'DELETE', cookie: s.cookie, headers: h })).status, 405);
  assert.equal((await call('/api/modules/other/v1/countries', { cookie: s.cookie, headers: h })).status, 403);
  assert.equal(referenceRoute('/v1/countries', new URLSearchParams('status=all'))?.action, 'read');
});

test('[RF-6] cross-site, non-JSON and unexpected-host requests are refused', async () => {
  const body = { email: 'admin@gi.example', password };
  assert.equal((await call('/api/shell/login', { method: 'POST', body, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call('/api/shell/login', { method: 'POST', body, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
  assert.equal((await call('/api/shell/login', { method: 'POST', body: 'email=a', headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status, 403);
  assert.equal((await call('/api/shell/login', { method: 'POST', body: 'null' })).status, 400);
  const status = await new Promise((ok) => request(`${base}/`, { headers: { host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode); }).end());
  assert.equal(status, 421);
});

test('[RF-7] repeated failures are limited', async () => {
  const bad = () => call('/api/shell/login', { method: 'POST', body: { email: 'viewer@sun.example', password: 'nope' } });
  for (let i = 0; i < 3; i++) assert.equal((await bad()).status, 401);
  assert.equal((await bad()).status, 429);
});

test('[RF-7] parallel attempts cannot get past the limit', async () => {
  const slow = fixturesProvider({ themesDir: themes, password });
  const s2 = createShellServer({ provider: { ...slow, signIn: async (...a) => { await new Promise((r) => setTimeout(r, 100)); return slow.signIn(...a); } }, reference: fixturesReference(), distDir: dist, rateLimit: createRateLimit({ max: 3 }), log: () => {} });
  const at = await listen(s2);
  try {
    const all = await Promise.all(Array.from({ length: 8 }, () => call('/api/shell/login', { method: 'POST', body: { email: 'viewer@sun.example', password: 'nope' }, at })));
    assert.deepEqual(all.map((r) => r.status).sort(), [401, 401, 401, 429, 429, 429, 429, 429]);
  } finally { s2.closeAllConnections(); s2.close(); }
});

test('[RF-3] a session ends at its maximum lifetime even while it is used', () => {
  let t = 0;
  const store = createSessionStore({ idleSeconds: 100, maxSeconds: 250, now: () => t });
  const { id } = store.create({ credential: 'x' });
  for (t = 90_000; t < 250_000; t += 90_000) assert.ok(store.get(id), `alive at ${t}`);
  t = 251_000;
  assert.equal(store.get(id), undefined);
});

test('[RF-3] a provider that cannot end an expired session is logged', async () => {
  const logged = [];
  const inner = fixturesProvider({ themesDir: themes, password });
  const s2 = createShellServer({ provider: { ...inner, signOut: async () => false }, reference: fixturesReference(), distDir: dist, sessionOptions: { idleSeconds: 2 }, log: (m) => logged.push(m) });
  const at = await listen(s2);
  try {
    const s = await signIn('admin@gi.example', at);
    await new Promise((r) => setTimeout(r, 2200));
    assert.equal((await call('/api/shell/context', { cookie: s.cookie, at })).status, 401);
    await new Promise((r) => setImmediate(r));
    assert.match(logged.join(), /could not end an expired provider session/);
  } finally { s2.closeAllConnections(); s2.close(); }
});

test('static: page routes serve the app, nothing outside dist is reachable', async () => {
  for (const path of ['/', '/m/countries', '/m/anything/deep']) assert.equal(await (await call(path)).text(), '<!doctype html>app', path);
  for (const path of ['/..%2fsecret.txt', '/%2e%2e%2fsecret.txt', '/missing.js', '/%E0%A4%A']) assert.equal((await call(path)).status, 404, path);
  assert.match((await call('/')).headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

test('[RF-2][RF-14] provider failures: 503 keeps the session, a refused sign-out keeps it too', async () => {
  let down = false;
  let endable = false;
  const inner = fixturesProvider({ themesDir: themes, password });
  const flaky = {
    ...inner,
    describe: async (...a) => { if (down) throw new Unavailable('down'); return inner.describe(...a); },
    signOut: async (c) => (endable ? inner.signOut(c) : false),
  };
  const s2 = createShellServer({ provider: flaky, reference: httpReference({ url: 'http://127.0.0.1:1' }), distDir: dist, log: () => {} });
  const at = await listen(s2);
  try {
    const s = await signIn('admin@gi.example', at);
    const api = () => call('/api/modules/countries/v1/countries', { cookie: s.cookie, headers: { 'x-gi-context': s.context.contextId }, at });
    assert.equal((await api()).status, 503, 'reference unreachable');
    down = true;
    assert.equal((await call('/api/shell/context', { cookie: s.cookie, at })).status, 503);
    down = false;
    assert.equal((await call('/api/shell/logout', { method: 'POST', body: {}, cookie: s.cookie, at })).status, 502);
    assert.equal((await call('/api/shell/context', { cookie: s.cookie, at })).status, 200);
    endable = true;
    assert.equal((await call('/api/shell/logout', { method: 'POST', body: {}, cookie: s.cookie, at })).status, 200);
  } finally { s2.closeAllConnections(); s2.close(); }
});

test('branding provider: the service cookie stays on the server and its answers are checked', async () => {
  const seen = [];
  const answer = (status, body, cookies = []) => ({ status, headers: { getSetCookie: () => cookies, get: () => null }, arrayBuffer: async () => Buffer.from(JSON.stringify(body)) });
  const p = brandingProvider({
    url: 'http://branding.test',
    fetchFn: async (u, init) => {
      seen.push({ path: u.pathname, cookie: init.headers.cookie, redirect: init.redirect });
      if (u.pathname.endsWith('/login')) return answer(200, { ok: true }, ['gi_sb_at=tok; Path=/; HttpOnly; Max-Age=3600', 'gi_sb_tenant=; Max-Age=0']);
      if (u.pathname.endsWith('/session')) return answer(200, { backend: 'supabase', email: 'a@b.example', memberships: [{ tenantId: 't-a', role: 'viewer' }, { tenantId: '../x', role: 'viewer' }] });
      return answer(403, {});
    },
  });
  assert.deepEqual(await p.signIn('a@b.example', 'x'), { credential: 'tok', maxAgeSeconds: 3600 });
  assert.deepEqual(await p.describe('tok', 't-a'), { email: 'a@b.example', tenants: [{ tenantId: 't-a', name: 't-a', role: 'viewer' }] });
  assert.equal((await p.theme('tok', 't-a', 'active')).status, 403);
  assert.equal((await p.theme('tok', 't-a', '../secret')).status, 404);
  assert.equal(seen.at(-1).cookie, 'gi_sb_at=tok; gi_sb_tenant=t-a');
  assert.ok(seen.every((c) => c.redirect === 'error'));
  await assert.rejects(brandingProvider({ url: 'http://127.0.0.1:1' }).signIn('a', 'b'), Unavailable);
});

test('an invalid idle timeout is refused instead of disabling the expiry', () => {
  for (const idleSeconds of [Number('30m'), 0, -1, Infinity]) assert.throws(() => createSessionStore({ idleSeconds }), /GI_SHELL_IDLE_SECONDS/);
});

test('[RF-16] without a session the context still says where identity and data come from', async () => {
  const r = await call('/api/shell/context');
  assert.equal(r.status, 401);
  assert.deepEqual((await r.json()).sources, { identity: 'fixtures', reference: 'fixtures' });
});

test('[RF-17] a body over the limit gets a 413, not a cut connection', async () => {
  const r = await call('/api/shell/login', { method: 'POST', body: JSON.stringify({ email: 'a'.repeat(200_000), password: 'x' }) });
  assert.equal(r.status, 413);
  // Far over it too.
  assert.equal((await call('/api/shell/login', { method: 'POST', body: JSON.stringify({ email: 'a'.repeat(3_000_000) }) })).status, 413);
});

test('[RF-17] a client that leaves in the middle of its body is not logged as a server error', async () => {
  const logged = [];
  const s2 = createShellServer({ provider, reference: fixturesReference(), distDir: dist, log: (...m) => logged.push(m) });
  const at = new URL(await listen(s2));
  try {
    const socket = connect(Number(at.port), at.hostname);
    await new Promise((ok) => socket.on('connect', ok));
    socket.write(`POST /api/shell/login HTTP/1.1\r\nHost: ${at.host}\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{"email":`);
    await new Promise((r) => setTimeout(r, 200));
    socket.destroy();
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(logged, []);
  } finally { s2.closeAllConnections(); s2.close(); }
});

test('[RF-16] the theme of a revoked membership is refused even if the provider would serve it', async () => {
  const inner = fixturesProvider({ themesDir: themes, password });
  const careless = { ...inner, theme: async () => ({ status: 200, type: 'application/json', body: Buffer.from('{}') }) };
  const s2 = createShellServer({ provider: careless, reference: fixturesReference(), distDir: dist, log: () => {} });
  const at = await listen(s2);
  try {
    const s = await signIn('admin@gi.example', at);
    const theme = () => call('/api/shell/themes/fixture-teal/active', { cookie: s.cookie, at });
    assert.equal((await theme()).status, 200);
    delete inner.memberships.get('admin@gi.example')['fixture-teal'];
    assert.equal((await theme()).status, 403);
  } finally { s2.closeAllConnections(); s2.close(); }
});

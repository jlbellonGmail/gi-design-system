// Pilot branding API, Supabase backend, logout path only: a local HTTP stand-in plays Auth. The database pool is
// created but never used on this path (pg connects lazily), so no database is needed.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

let auth; let api; let base = ''; let status = 204; let userOk = false;
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

before(async () => {
  auth = createServer((req, res) => {
    if (userOk && req.url === '/auth/v1/user') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: '00000000-0000-4000-8000-0000000000e3', email: 'viewer@e3-prueba.gi.example' })); }
    res.writeHead(req.url === '/auth/v1/logout?scope=local' ? status : 404); res.end();
  });
  const authUrl = await listen(auth);
  Object.assign(process.env, { GI_BRANDING_BACKEND: 'supabase', GI_SUPABASE_URL: authUrl, GI_SUPABASE_PUBLISHABLE_KEY: 'pk', GI_SUPABASE_DB_URL: 'postgresql://nobody@127.0.0.1:9/none' });
  const { handle } = await import('../server/branding-api.mjs');
  api = createServer((req, res) => handle(req, res, new URL(req.url, 'http://127.0.0.1')));
  base = await listen(api);
});
after(() => { auth?.close(); api?.close(); });

test('[G07] development API: every response says so; an unexpected error is a 500 with a reference, never its message', async () => {
  // A signed-in request whose database is unreachable (the pool points at a closed port): the error stays in the log.
  userOk = true;
  const r = await fetch(`${base}/api/branding/session`, { headers: { cookie: 'gi_sb_at=tok' } });
  userOk = false;
  const body = await r.json();
  assert.equal(r.status, 500);
  assert.equal(body.error, 'internal error');
  assert.match(body.ref, /^[0-9a-f]{8}$/);
  assert.doesNotMatch(JSON.stringify(body), /ECONNREFUSED|127\.0\.0\.1|connect|postgres/i, 'no database detail');
  assert.equal(r.headers.get('x-gi-service'), 'gi-branding-api; stage=development');
  const bad = await fetch(`${base}/api/branding/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'invalid JSON body' });
  for (const body of ['null', '1', '[]']) {
    const r2 = await fetch(`${base}/api/branding/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    assert.equal(r2.status, 400, `body ${body}: not an object`);
  }
  assert.equal(bad.headers.get('x-gi-service'), 'gi-branding-api; stage=development');
  // A body over the limit gets its 413 (the socket is not torn down before the answer).
  const big = await fetch(`${base}/api/branding/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(1_100_000) });
  assert.equal(big.status, 413);
  assert.equal((await big.json()).message, 'body too large');
});

test('[G07] development API: a cookie with a malformed percent-escape is no session (401), never a 500', async () => {
  const bad = { cookie: 'gi_sb_at=%E0%A4%A; gi_sb_tenant=%' };
  const r = await fetch(`${base}/api/branding/session`, { headers: bad });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error, 'no session');
  const out = await fetch(`${base}/api/branding/logout`, { method: 'POST', headers: bad });
  assert.equal(out.status, 200);
});

test('[G07] development API: a failed start is a 500 with a reference, never its message, and is retried', async () => {
  // A second instance of the module whose configuration is refused at start (remote database without a pinned CA).
  const saved = process.env.GI_SUPABASE_DB_URL;
  process.env.GI_SUPABASE_DB_URL = 'postgresql://nobody@db.secret-host.example:5432/none';
  const mod = await import('../server/branding-api.mjs?start-failure');
  const server = createServer((req, res) => mod.handle(req, res, new URL(req.url, 'http://127.0.0.1')));
  const url = await listen(server);
  try {
    const r = await fetch(`${url}/api/branding/session`);
    const body = await r.json();
    assert.equal(r.status, 500);
    assert.deepEqual(Object.keys(body).sort(), ['error', 'ref']);
    assert.doesNotMatch(JSON.stringify(body), /secret-host|GI_SUPABASE|CA/, 'no configuration detail');
    process.env.GI_SUPABASE_DB_URL = saved;
    assert.notEqual((await fetch(`${url}/api/branding/session`)).status, 500, 'the start is retried once the configuration is fixed');
  } finally { process.env.GI_SUPABASE_DB_URL = saved; server.close(); }
});

const logout = (cookie) => fetch(`${base}/api/branding/logout`, { method: 'POST', headers: cookie ? { cookie } : {} });

test('[G07] pilot logout: the cookie is cleared only when Auth ended the session; otherwise 502 and the cookie stays', async () => {
  for (const [s, code] of [[204, 200], [403, 200], [401, 502], [404, 502], [500, 502]]) {
    status = s;
    const r = await logout('gi_sb_at=tok; gi_sb_tenant=t');
    assert.equal(r.status, code, `Auth ${s}`);
    const cleared = r.headers.getSetCookie();
    if (code === 200) assert.ok(cleared.some((c) => /^gi_sb_at=;.*Max-Age=0/.test(c)), `Auth ${s}: cookie cleared`);
    else assert.deepEqual(cleared, [], `Auth ${s}: no cookie touched, the session can be logged out again`);
  }
  auth.close();
  assert.equal((await logout('gi_sb_at=tok')).status, 502, 'Auth unreachable: not ended');
  assert.equal((await logout()).status, 200, 'no session cookie: nothing to end');
});

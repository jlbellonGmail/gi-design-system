// Pilot branding API, Supabase backend, logout path only: a local HTTP stand-in plays Auth. The database pool is
// created but never used on this path (pg connects lazily), so no database is needed.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

let auth; let api; let base = ''; let status = 204;
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

before(async () => {
  auth = createServer((req, res) => { res.writeHead(req.url === '/auth/v1/logout?scope=local' ? status : 404); res.end(); });
  const authUrl = await listen(auth);
  Object.assign(process.env, { GI_BRANDING_BACKEND: 'supabase', GI_SUPABASE_URL: authUrl, GI_SUPABASE_PUBLISHABLE_KEY: 'pk', GI_SUPABASE_DB_URL: 'postgresql://nobody@127.0.0.1:9/none' });
  const { handle } = await import('../server/branding-api.mjs');
  api = createServer((req, res) => handle(req, res, new URL(req.url, 'http://127.0.0.1')));
  base = await listen(api);
});
after(() => { auth?.close(); api?.close(); });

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

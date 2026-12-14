// Supabase Auth helpers without a Supabase stack: a local HTTP stand-in answers with the statuses Auth uses.
// Gate tag: [G07] isolation (a logout that did not end the session must not look like one that did).
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import { ACCESS_TOKEN_SETTING, postgresRepository, supabaseClaims, supabaseMemberships, supabaseSignOut, supabaseUser } from '@gi/branding';

let server: Server;
let url = '';
let status = 204;
const seen: { path: string; auth?: string }[] = [];
const token = (payload: object) => ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');
const SESSION = '0e300000-0000-4000-8000-00000000abcd';

before(async () => {
  server = createServer((req, res) => {
    seen.push({ path: req.url!, auth: req.headers.authorization });
    if (req.url === '/auth/v1/user') { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'u-1', email: 'a@e3-prueba.gi.example' })); return; }
    res.writeHead(status); res.end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => server.close());

test('[G07] supabaseSignOut: only an ended session counts as signed out; anything else keeps the token for a retry', async () => {
  const cfg = { url, publishableKey: 'pk' };
  // 204: ended now. 403: Auth no longer has the session (measured for a repeated logout). 401 may be an expired token or
  // a rejected apikey: not proof that the session ended, so it is a failure like any other status.
  for (const [s, ended] of [[204, true], [200, true], [403, true], [401, false], [404, false], [500, false], [502, false]] as const) {
    status = s;
    assert.equal(await supabaseSignOut(cfg, 'tok'), ended, `status ${s}`);
  }
  assert.deepEqual(seen.at(-1), { path: '/auth/v1/logout?scope=local', auth: 'Bearer tok' });
  await assert.rejects(supabaseSignOut({ url: 'http://127.0.0.1:9', publishableKey: 'pk' }, 'tok'), 'no answer is an error the caller maps to «not ended»');
});

test('[G07] supabaseUser: the session id comes from the token only after Auth accepted it, and reaches the claims', async () => {
  const cfg = { url, publishableKey: 'pk' };
  status = 200;
  const u = await supabaseUser(cfg, token({ sub: 'u-1', session_id: SESSION }));
  assert.deepEqual(u, { id: 'u-1', email: 'a@e3-prueba.gi.example', sessionId: SESSION });
  assert.equal(supabaseClaims(u!).session_id, SESSION);
  assert.equal((await supabaseUser(cfg, token({ sub: 'u-1', session_id: 'not a uuid' })))?.sessionId, undefined, 'a malformed session id is dropped');
  assert.equal('session_id' in supabaseClaims((await supabaseUser(cfg, 'garbage'))!), false, 'an unreadable payload gives no session');
  status = 401;
  assert.equal(await supabaseUser(cfg, token({ sub: 'u-1', session_id: SESSION })), undefined, 'a token Auth rejects gives no user, whatever it claims');
});

test('[G07] the access token reaches the database only transaction-locally, before the role switch (gi-core/008)', async () => {
  const seen: { sql: string; params?: unknown[] }[] = [];
  const tx = { async query(sql: string, params?: unknown[]) { seen.push({ sql, params }); return { rows: [] }; } };
  const db = { ...tx, transaction: async <T>(fn: (q: typeof tx) => Promise<T>) => fn(tx) };
  const user = { id: '0e300000-0000-4000-8000-0000000000aa', email: null, sessionId: SESSION };
  await supabaseMemberships(db, user, { schema: 'gi_branding', role: 'gi_branding_runtime', accessToken: 'h.p.s' });
  await postgresRepository(db, { role: 'gi_branding_runtime', schema: 'gi_branding', jwtClaims: supabaseClaims(user), accessToken: 'h.p.s' }).withTenant('t', async () => undefined);
  for (const start of [0, seen.findIndex((x, i) => i > 0 && x.params?.[0] === 'app.tenant_id')]) {
    const run = seen.slice(start);
    const token = run.findIndex((x) => x.params?.[0] === ACCESS_TOKEN_SETTING);
    const role = run.findIndex((x) => /^set local role /.test(x.sql));
    assert.ok(token >= 0 && role > token, 'token set before set local role');
    assert.match(run[token]!.sql, /set_config\(\$1, \$2, true\)/, 'transaction-local');
    assert.equal(run[token]!.params?.[1], 'h.p.s');
  }
  seen.length = 0;
  await supabaseMemberships(db, user, { schema: 'gi_branding', role: 'gi_branding_runtime' });
  assert.ok(!seen.some((x) => x.params?.[0] === ACCESS_TOKEN_SETTING), 'no token, no setting');
});

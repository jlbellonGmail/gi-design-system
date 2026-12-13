// Supabase Auth helpers without a Supabase stack: a local HTTP stand-in answers with the statuses Auth uses.
// Gate tag: [G07] isolation (a logout that did not end the session must not look like one that did).
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import { supabaseClaims, supabaseSignOut, supabaseUser } from '@gi/branding';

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
  // 204: ended now. 403: Auth no longer has the session (measured for a repeated logout). 401: an expired token, whose
  // session the database no longer accepts (gi-core/007) and that nobody can refresh (the API keeps no refresh token).
  for (const [s, ended] of [[204, true], [200, true], [403, true], [401, true], [404, false], [500, false], [502, false]] as const) {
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

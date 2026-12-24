// Branding on the GI core variant (migrations/gi-core): memberships and roles from the existing core module,
// tables in schema gi_branding, logos in the private bucket gi-branding-assets, and the API connected as the
// restricted role gi_branding_api, which can only SET ROLE gi_branding_runtime (migrations/gi-core/004). Two TEST tenants and four fictitious users (scripts/gi-core/test-tenants.mjs).
//   GI_CORE_TARGET=local  (default) disposable replica on the local Supabase stack; deploys it first. CI job "supabase".
//   GI_CORE_TARGET=gi-dev the deployed gi-dev project (after scripts/gi-core/deploy.mjs --target gi-dev), through the
//                         operator's Supabase CLI session; regenerates the test users' passwords.
//   node --conditions=gi-source --test packages/branding/test/gi-core.ci.ts
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalogFromRepo } from '@gi/theme-build';
import { ACCESS_TOKEN_SETTING, ADMIN_ROLE, BrandingError, GI_BRANDING_RUNTIME_ROLE as RUNTIME, GI_BRANDING_SCHEMA, createBrandingService, postgresRepository, supabaseClaims, supabaseMemberships, supabasePgClient, supabaseSignIn, supabaseSignOut, supabaseStorageBlobs, supabaseUser, type Actor, type ThemeSpecV1 } from '@gi/branding';
// @ts-expect-error plain ESM scripts without types
import { deploy } from '../../../scripts/gi-core/deploy.mjs';
// @ts-expect-error plain ESM scripts without types
import { BUCKET, adminRunner, apiPool, secretFile } from '../../../scripts/gi-core/target.mjs';
// @ts-expect-error plain ESM scripts without types
import { TEST_ROLE_NAMES, TEST_TENANTS, seedTestTenants } from '../../../scripts/gi-core/test-tenants.mjs';

const target: 'local' | 'gi-dev' = process.env.GI_CORE_TARGET === 'gi-dev' ? 'gi-dev' : 'local';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const catalog = loadCatalogFromRepo(root);
const A: string = TEST_TENANTS.a.id;
const B: string = TEST_TENANTS.b.id;
const enc = (s: string) => new TextEncoder().encode(s);
const svg = (label: string) => enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 16"><title>${label}</title><rect width="16" height="16" fill="#0b62c4"/></svg>`);
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof BrandingError ? e.code : `UNEXPECTED ${e}`));
const spec = (tenantId: string, brand: Partial<ThemeSpecV1['brand']> = {}): ThemeSpecV1 => ({ schemaVersion: 1, tenantId, revision: 1, baseTokenVersion: catalog.tokenVersion, brand: { seedSrgb: '#0b62c4', radiusPreset: 'rounded', fontPreset: 'gi', ...brand }, defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' } } as ThemeSpecV1);

let keys: { url: string; publishableKey: string };
let pool: pg.Pool;
let admin: { sql(text: string, o?: { write?: boolean }): Promise<any[]>; end(): Promise<void> };
let users: { key: string; email: string; password: string }[];
const cfg = () => ({ url: keys.url, publishableKey: keys.publishableKey });

before(async () => {
  if (target === 'local') await deploy('local');
  await seedTestTenants(target);
  admin = await adminRunner(target);
  keys = (admin as unknown as { keys: typeof keys }).keys;
  users = secretFile(target, 'test-users.json').value.users;
  pool = apiPool(target, secretFile(target, 'branding-api.json').value.password);
});
after(async () => { await pool?.end(); await admin?.end(); });

async function login(key: string) {
  const u = users.find((x) => x.key === key)!;
  const session = await supabaseSignIn(cfg(), u.email, u.password);
  assert.ok(session, `sign-in ${key}`);
  const user = (await supabaseUser(cfg(), session.accessToken))!;
  assert.match(user.sessionId ?? '', /^[0-9a-f-]{36}$/, `${key}: the verified user carries the token's Auth session`);
  const db = supabasePgClient(pool);
  const memberships = await supabaseMemberships(db, user, { schema: GI_BRANDING_SCHEMA, role: RUNTIME, accessToken: session.accessToken });
  const service = () => createBrandingService({ repository: postgresRepository(db, { role: RUNTIME, jwtClaims: supabaseClaims(user), schema: GI_BRANDING_SCHEMA, accessToken: session.accessToken }), catalog, blobs: supabaseStorageBlobs(cfg(), session.accessToken, BUCKET) });
  const actor = (tenantId: string, roles?: string[]): Actor => ({ userId: user.email ?? user.id, tenantId, roles: roles ?? (memberships.find((m) => m.tenantId === tenantId)?.role === ADMIN_ROLE ? [ADMIN_ROLE] : []) });
  return { user, token: session.accessToken, refreshToken: session.refreshToken, memberships, service, actor };
}

test(`[G07][${target}] memberships and roles come from GI core: branding:manage makes the admin`, async () => {
  assert.deepEqual((await login('admin.a')).memberships, [{ tenantId: A, role: 'branding-admin', name: TEST_TENANTS.a.name }]);
  assert.deepEqual((await login('viewer.a')).memberships, [{ tenantId: A, role: 'viewer', name: TEST_TENANTS.a.name }]);
  assert.deepEqual((await login('admin.b')).memberships, [{ tenantId: B, role: 'branding-admin', name: TEST_TENANTS.b.name }]);
  assert.deepEqual((await login('outsider')).memberships, []);
  assert.equal(await supabaseSignIn(cfg(), 'admin.a@e3-prueba.gi.example', 'not-the-password-123'), undefined);
});

test(`[G07][${target}] the API role has no privileges of its own: only SET ROLE ${RUNTIME}`, async () => {
  const c = await pool.connect();
  try {
    for (const sql of [`select 1 from ${GI_BRANDING_SCHEMA}.theme_revision limit 1`, 'select 1 from core.memberships limit 1']) {
      await assert.rejects(c.query(sql), /permission denied/, sql);
    }
    // gi-dev also hosts GI-COMMON-REFERENCE; the replica has no reference schema at all.
    await assert.rejects(c.query('select 1 from reference.country limit 1'), target === 'gi-dev' ? /permission denied/ : /permission denied|does not exist/);
    // Roles that exist on every target must be refused for lack of permission, not because they are missing.
    for (const role of ['authenticated', 'anon', 'service_role', 'postgres', 'gi_branding_core_reader']) await assert.rejects(c.query(`set role ${role}`), /permission denied to set role/, role);
    await assert.rejects(c.query('set role reference_owner'), target === 'gi-dev' ? /permission denied to set role/ : /permission denied|does not exist/);
    await c.query(`set role ${RUNTIME}`);
    assert.equal((await c.query('select current_user as u')).rows[0].u, RUNTIME, 'the one role it can SET');
    await c.query('reset role');
    const r = await c.query('select rolsuper, rolbypassrls, rolinherit, rolcreaterole, rolcreatedb, rolreplication from pg_roles where rolname = current_user');
    assert.deepEqual(r.rows[0], { rolsuper: false, rolbypassrls: false, rolinherit: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false });
    // Its only membership: the runtime role, usable by SET ROLE but not inherited, and not grantable onwards.
    const m = await c.query(`select g.rolname, a.admin_option, a.inherit_option, a.set_option from pg_auth_members a join pg_roles g on g.oid = a.roleid join pg_roles u on u.oid = a.member where u.rolname = current_user`);
    assert.deepEqual(m.rows, [{ rolname: RUNTIME, admin_option: false, inherit_option: false, set_option: true }]);
    // gi-core/010 and the deploy: the role can change its own stored defaults and password (PostgreSQL allows it); each
    // deploy restores them, and this reads them back: only the statement timeout of 003 and at most 30 connections.
    // The triggers of 010 cannot be skipped: session_replication_role is superuser-only and not granted (gi-core/011).
    await assert.rejects(c.query('set session_replication_role = replica'), /permission denied/, 'API role: session_replication_role');
    await c.query(`set role ${RUNTIME}`);
    await assert.rejects(c.query('set session_replication_role = replica'), /permission denied/, 'runtime: session_replication_role');
    await c.query('reset role');
    const st = await c.query("select r.rolconnlimit as lim, coalesce((select array_agg(x order by x) from pg_db_role_setting d, unnest(d.setconfig) x where d.setrole = r.oid), '{}') as settings from pg_roles r where r.rolname = current_user");
    assert.deepEqual(st.rows[0], { lim: 30, settings: ['statement_timeout=8s'] });
  } finally { c.release(); }
});

// What the API role's password gives, at most: the runtime role with any claims and settings. It reaches branding
// only, and inside branding only as the user of a token Auth accepts (next test). Here with A's real token.
test(`[G07][${target}] the runtime role reaches gi_branding only: not core, Auth, Storage or other schemas`, async () => {
  const a = await login('admin.a');
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('select set_config($1, $2, true), set_config($3, $4, true)', ['request.jwt.claims', JSON.stringify(supabaseClaims(a.user)), ACCESS_TOKEN_SETTING, a.token]);
    await c.query(`set local role ${RUNTIME}`);
    // The membership functions answer for the token's user, read under core's own policies.
    assert.deepEqual((await c.query(`select tenant_id, role from ${GI_BRANDING_SCHEMA}.my_memberships()`)).rows, [{ tenant_id: A, role: 'branding-admin' }]);
    for (const sql of ['select 1 from core.memberships limit 1', 'select 1 from core.tenants limit 1', 'select 1 from core.user_profiles limit 1', 'select 1 from core.roles limit 1', 'select 1 from auth.users limit 1', 'select 1 from storage.objects limit 1', 'select 1 from storage.buckets limit 1', 'set role authenticated', 'set role gi_branding_core_reader']) {
      await c.query('savepoint probe');
      await assert.rejects(c.query(sql), /permission denied/, sql);
      await c.query('rollback to savepoint probe');
    }
    // Every relation it can read or write (schema usage and a table privilege) is in gi_branding.
    const reach = await c.query(`select distinct n.nspname as schema from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'v', 'm', 'p', 'f') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_toast%'
        and has_schema_privilege(n.oid, 'usage') and has_table_privilege(c.oid, 'select, insert, update, delete')`);
    assert.deepEqual(reach.rows, [{ schema: GI_BRANDING_SCHEMA }]);
    // The only SECURITY DEFINER functions it can call are the two membership ones (trigger and event trigger functions
    // cannot be called directly): a new definer function granted to it later must fail here, not only in a manual measure.
    const definers = await c.query(`select n.nspname || '.' || p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.prosecdef and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
        and has_schema_privilege(n.oid, 'usage') and has_function_privilege(p.oid, 'execute') order by 1`);
    assert.deepEqual(definers.rows.map((r) => r.fn), [`${GI_BRANDING_SCHEMA}.member_role`, `${GI_BRANDING_SCHEMA}.my_memberships`]);
  } finally { await c.query('rollback').catch(() => {}); c.release(); }
  // The definer functions cannot be hijacked through the session's temporary schema: with the runtime role, shadow
  // the types they use in pg_temp with domains whose CHECK raises, and call both functions (they must not notice).
  // A token the database has not verified yet, so the whole path of gi-core/008 and 009 runs under the shadowing:
  // the Auth request, auth_accepts() and the cache write. (PostgreSQL never looks up functions or operators in
  // pg_temp, so types are the way in.)
  const u = users.find((x) => x.key === 'admin.a')!;
  const signed = (await supabaseSignIn(cfg(), u.email, u.password))!;
  const unseen = (await supabaseUser(cfg(), signed.accessToken))!;
  const c2 = await pool.connect();
  try {
    await c2.query('begin');
    await c2.query('select set_config($1, $2, true), set_config($3, $4, true), set_config($5, $6, true)', ['request.jwt.claims', JSON.stringify(supabaseClaims(unseen)), ACCESS_TOKEN_SETTING, signed.accessToken, 'app.tenant_id', A]);
    await c2.query(`set local role ${RUNTIME}`);
    await c2.query("create function pg_temp.hijacked(v anyelement) returns boolean language plpgsql as 'begin raise exception ''hijacked: definer ran pg_temp code''; end'");
    for (const [t, base] of [['text', 'text'], ['uuid', 'uuid'], ['bool', 'bool'], ['boolean', 'bool'], ['jsonb', 'jsonb'], ['bytea', 'bytea'], ['integer', 'int4'], ['int4', 'int4'], ['timestamptz', 'timestamptz'], ['interval', 'interval'], ['float8', 'float8']]) await c2.query(`create domain pg_temp.${t} as pg_catalog.${base} check (pg_temp.hijacked(value))`);
    assert.deepEqual((await c2.query(`select tenant_id, role from ${GI_BRANDING_SCHEMA}.my_memberships()`)).rows, [{ tenant_id: A, role: 'branding-admin' }]);
    assert.equal((await c2.query(`select ${GI_BRANDING_SCHEMA}.member_role($1::pg_catalog.text) as r`, [A])).rows[0].r, 'branding-admin');
    // The actor binding trigger (gi-core/010, 011) under the same shadowing: a write with A's own name goes through.
    await c2.query(`insert into ${GI_BRANDING_SCHEMA}.theme_draft (id, tenant_id, spec, created_by) values (pg_catalog.gen_random_uuid(), $1::pg_catalog.text, '{}'::pg_catalog.jsonb, $2::pg_catalog.text)`, [A, unseen.email]);
  } finally { await c2.query('rollback').catch(() => {}); c2.release(); }
  await supabaseSignOut(cfg(), signed.accessToken);

  // authenticated (PostgREST, Storage) keeps only what the logo bucket's policies call: member_role().
  const [{ j }] = await admin.sql(`select json_build_object(
    'tables', (select count(*) from pg_tables where schemaname = '${GI_BRANDING_SCHEMA}' and has_table_privilege('authenticated', format('%I.%I', schemaname, tablename), 'select, insert, update, delete')),
    'my_memberships', has_function_privilege('authenticated', '${GI_BRANDING_SCHEMA}.my_memberships()', 'execute'),
    'member_role', has_function_privilege('authenticated', '${GI_BRANDING_SCHEMA}.member_role(text)', 'execute')) as j`);
  assert.deepEqual({ ...j, tables: Number(j.tables) }, { tables: 0, my_memberships: false, member_role: true });
});

// Identity. The API password gives the runtime role with any claims and any setting; since gi-core/008 the identity
// comes only from gi_branding.access_token, after Supabase Auth verified that token (006 and 007 still apply on top:
// a live session of that user, inside the token window, within not_after). Two fictitious tenants: tenant B's admin,
// holding the API password, tries to act as tenant A's admin.
test(`[G07][${target}] identity only from a token Auth verified: the API password plus another user's sub and session_id get nothing`, async () => {
  const a = await login('admin.a');
  const b = await login('admin.b');
  const probe = async (opts: { token?: string; claims?: unknown; legacySub?: string; timeZone?: string; readOnly?: boolean; settings?: Record<string, string> } = {}) => {
    const c = await pool.connect();
    try {
      await c.query(opts.readOnly ? 'begin transaction read only' : 'begin');
      await c.query('select set_config($1, $2, true)', ['app.tenant_id', A]);
      for (const [k, v] of Object.entries(opts.settings ?? {})) await c.query('select set_config($1, $2, true)', [k, v]);
      if (opts.claims) await c.query('select set_config($1, $2, true)', ['request.jwt.claims', JSON.stringify(opts.claims)]);
      if (opts.legacySub) await c.query('select set_config($1, $2, true)', ['request.jwt.claim.sub', opts.legacySub]);
      if (opts.token !== undefined) await c.query('select set_config($1, $2, true)', [ACCESS_TOKEN_SETTING, opts.token]);
      if (opts.timeZone) await c.query('select set_config($1, $2, true)', ['TimeZone', opts.timeZone]);
      await c.query(`set local role ${RUNTIME}`);
      const memberships = (await c.query(`select tenant_id, role from ${GI_BRANDING_SCHEMA}.my_memberships()`)).rows;
      const role = (await c.query(`select ${GI_BRANDING_SCHEMA}.member_role($1) as r`, [A])).rows[0].r;
      const visible = Number((await c.query(`select count(*) as n from ${GI_BRANDING_SCHEMA}.theme_revision`)).rows[0].n);
      if (opts.readOnly) return { memberships, role, visible, write: 'read-only' };
      await c.query('savepoint w');
      const write = await c.query(`insert into ${GI_BRANDING_SCHEMA}.theme_draft (id, tenant_id, spec, created_by) values (gen_random_uuid(), $1, '{}', $2)`, [A, a.user.email]).then(() => 'written', (e) => (/row-level security|ACTOR: created_by must name the verified user/.test(String(e)) ? 'refused' : `UNEXPECTED ${e}`));
      return { memberships, role, visible, write };
    } finally { await c.query('rollback').catch(() => {}); c.release(); }
  };
  const none = { memberships: [], role: null, visible: 0, write: 'refused' };
  // What the API sets for a signed-in user: the verified user's claims (core's own RLS reads them) and its token.
  const as = (x: { user: Parameters<typeof supabaseClaims>[0]; token: string }) => ({ claims: supabaseClaims(x.user), token: x.token });
  const real = await probe(as(a));
  assert.deepEqual(real.memberships, [{ tenant_id: A, role: 'branding-admin' }]);
  assert.equal(real.role, 'branding-admin');
  assert.equal(real.write, 'written', 'the real token of A\'s admin writes');
  // The impersonation: B's admin knows the API password and A's sub and session_id (they are in the payload of any
  // of A's tokens, also an expired one), but not a token Auth accepts.
  const claimsOfA = supabaseClaims(a.user);
  assert.deepEqual(await probe({ claims: claimsOfA }), none, 'A\'s exact claims (sub and live session_id) without a token');
  assert.deepEqual(await probe({ claims: claimsOfA, legacySub: a.user.id }), none, 'plus the legacy request.jwt.claim.sub');
  assert.deepEqual(await probe({ claims: claimsOfA, token: b.token }), none, 'A\'s claims with B\'s own valid token: claims and token disagree');
  const ownB = await probe(as(b));
  assert.deepEqual(ownB.memberships, [{ tenant_id: B, role: 'branding-admin' }], 'B with its own claims and token is B');
  assert.deepEqual({ role: ownB.role, visible: ownB.visible, write: ownB.write }, { role: null, visible: 0, write: 'refused' }, 'and gets nothing of A');
  // Forged tokens: A's payload under B's signature, a payload with A's sub and session_id and no valid signature, and
  // malformed values (including a header injection attempt): no identity and no error.
  const [hB, , sB] = b.token.split('.');
  const pA = a.token.split('.')[1]!;
  assert.deepEqual(await probe({ claims: claimsOfA, token: `${hB}.${pA}.${sB}` }), none, 'A\'s payload with B\'s signature');
  const unsigned = Buffer.from(JSON.stringify({ sub: a.user.id, session_id: a.user.sessionId, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url');
  assert.deepEqual(await probe({ claims: claimsOfA, token: `${hB}.${unsigned}.AAAA` }), none, 'a made-up payload of A');
  for (const t of ['', 'not-a-token', `${a.token}\r\nX-Injected: 1`, `${a.token}.extra`, 'x'.repeat(9000)]) assert.deepEqual(await probe({ claims: claimsOfA, token: t }), none, `malformed token ${JSON.stringify(t.slice(0, 20))}`);
  // Logging out ends that session at once, also for its verified (cached) token; another session of the user lives on.
  const second = await login('admin.a');
  assert.equal((await probe(as(second))).role, 'branding-admin');
  assert.equal(await supabaseSignOut(cfg(), second.token), true, 'logout');
  assert.deepEqual(await probe(as(second)), none, 'the ended session gives nothing, also from the verification cache');
  assert.equal((await probe(as(a))).role, 'branding-admin', 'the first session of the same user is unaffected');
  // gi-core/007 on the verified session: the token window, not_after, UTC, and a real refresh.
  const sid = (u: { sessionId?: string }) => { assert.match(u.sessionId ?? '', /^[0-9a-f-]{36}$/); return u.sessionId!; };
  const age = (id: string, set: string) => admin.sql(`update auth.sessions set ${set} where id = '${id}'`, { write: true });
  const stale = await login('admin.a');
  assert.equal((await probe(as(stale))).role, 'branding-admin');
  await age(sid(stale.user), "created_at = now() - interval '2 hours', updated_at = now() - interval '2 hours', refreshed_at = null");
  assert.deepEqual(await probe(as(stale)), none, 'a session whose last token was issued 2 h ago gives nothing');
  const capped = await login('admin.a');
  await age(sid(capped.user), "not_after = now() - interval '1 minute'");
  assert.deepEqual(await probe(as(capped)), none, 'a session past not_after gives nothing');
  const payload = JSON.parse(Buffer.from(stale.token.split('.')[1]!, 'base64url').toString('utf8')) as { exp: number; iat: number };
  assert.equal(payload.exp - payload.iat, 3600, 'Auth issues 3600 s tokens: the lifetime that gi-core/007 assumes');
  const w = await login('admin.a');
  const old = "created_at = now() - interval '2 hours', updated_at = now() - interval '2 hours'";
  await age(sid(w.user), `${old}, refreshed_at = (now() at time zone 'UTC') - interval '5 minutes'`);
  for (const tz of [undefined, 'Asia/Tokyo', 'America/Sao_Paulo']) assert.equal((await probe({ ...as(w), timeZone: tz })).role, 'branding-admin', `refreshed 5 min ago is valid (TimeZone ${tz ?? 'default'})`);
  await age(sid(w.user), `${old}, refreshed_at = (now() at time zone 'UTC') - interval '2 hours'`);
  assert.deepEqual(await probe({ ...as(w), timeZone: 'America/Sao_Paulo' }), none, 'refreshed 2 h ago is stale, also with a TimeZone west of UTC');
  await age(sid(w.user), "created_at = now() - interval '55 minutes', updated_at = now() - interval '55 minutes', refreshed_at = null");
  assert.equal((await probe(as(w))).role, 'branding-admin', 'issued 55 min ago: inside the window');
  await age(sid(w.user), "created_at = now() - interval '61 minutes', updated_at = now() - interval '61 minutes', refreshed_at = null");
  assert.deepEqual(await probe(as(w)), none, 'issued 61 min ago: outside the window');
  const renewedRes = await fetch(`${cfg().url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: cfg().publishableKey, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: w.refreshToken }) });
  assert.equal(renewedRes.status, 200, 'refresh');
  const renewedToken = ((await renewedRes.json()) as { access_token: string }).access_token;
  const renewedUser = (await supabaseUser(cfg(), renewedToken))!;
  assert.equal(renewedUser.sessionId, w.user.sessionId, 'a refresh keeps the session');
  assert.equal((await probe({ claims: supabaseClaims(renewedUser), token: renewedToken })).role, 'branding-admin', 'Auth moved the session into the window on refresh');
  // Auth unreachable: no identity (fail closed). Only on the local replica, where the endpoint can be changed safely.
  if (target === 'local') {
    // A token the database has not seen yet (login() already verifies, and so caches, its own).
    const u = users.find((x) => x.key === 'admin.a')!;
    const signed = (await supabaseSignIn(cfg(), u.email, u.password))!;
    const fresh = { user: (await supabaseUser(cfg(), signed.accessToken))!, token: signed.accessToken };
    const [{ j: ep }] = await admin.sql(`select json_build_object('url', url) as j from gi_branding_private.auth_endpoint`);
    await admin.sql(`update gi_branding_private.auth_endpoint set url = 'http://supabase_kong_unreachable-e3:8000'`, { write: true });
    try { assert.deepEqual(await probe(as(fresh)), none, 'Auth unreachable: nothing, and no error'); }
    finally { await admin.sql(`update gi_branding_private.auth_endpoint set url = '${String(ep.url).replace(/'/g, "''")}'`, { write: true }); }
    assert.equal((await probe(as(fresh))).role, 'branding-admin', 'the same token once Auth answers again');
    await supabaseSignOut(cfg(), fresh.token);
  }
  // Hardening of gi-core/009, with tokens the database has not verified yet. The caller cannot loosen or tighten the
  // request: http.timeout_msec (user-settable, it beats CURLOPT_TIMEOUT_MS) is pinned on the function. A read-only
  // transaction still gets the identity (the cache write is best effort).
  const unseen = async () => {
    const u = users.find((x) => x.key === 'admin.a')!;
    const signed = (await supabaseSignIn(cfg(), u.email, u.password))!;
    return { user: (await supabaseUser(cfg(), signed.accessToken))!, token: signed.accessToken };
  };
  const pinned = await unseen();
  assert.equal((await probe({ ...as(pinned), settings: { 'http.timeout_msec': '1' } })).role, 'branding-admin', 'http.timeout_msec = 1 set by the caller does not reach the request');
  const readOnly = await unseen();
  const ro = await probe({ ...as(readOnly), readOnly: true });
  assert.deepEqual({ role: ro.role, memberships: ro.memberships }, { role: 'branding-admin', memberships: [{ tenant_id: A, role: 'branding-admin' }] }, 'a read-only transaction, token not cached yet');
  // The decision on Auth's answer: true only for a 200 with the token's own user id, for a first-party user session
  // token; anything else is false, never NULL (008 let a 200 without "id" through as NULL).
  const pay = { sub: a.user.id, session_id: a.user.sessionId, role: 'authenticated', aud: 'authenticated', exp: 1 };
  const accepts = async (status: number | null, content: string | null, payload: unknown) =>
    (await admin.sql(`select gi_branding_private.auth_accepts(${status === null ? 'null' : status}, ${content === null ? 'null' : `'${content.replace(/'/g, "''")}'`}, ${payload === null ? 'null' : `'${JSON.stringify(payload).replace(/'/g, "''")}'::jsonb`}) as ok`, { write: true }))[0].ok; // as the deployer: on gi-dev a read-only query runs as a role that cannot execute it
  const body = JSON.stringify({ id: a.user.id, aud: 'authenticated' });
  assert.equal(await accepts(200, body, pay), true, 'Auth 200 with the token\'s user');
  for (const [label, st, content, p] of [
    ['200 {}', 200, '{}', pay], ['200 null', 200, 'null', pay], ['200 []', 200, '[]', pay], ['200 no body', 200, null, pay], ['200 not JSON', 200, '<html>', pay],
    ['200 id null', 200, '{"id":null}', pay], ['200 another user', 200, JSON.stringify({ id: b.user.id }), pay], ['401 with the right id', 401, body, pay],
    ['no status', null, body, pay], ['no payload', 200, body, null], ['payload without role', 200, body, { ...pay, role: undefined }],
    ['service_role payload', 200, body, { ...pay, role: 'service_role' }], ['another audience', 200, body, { ...pay, aud: 'other' }],
    ['an OAuth client token', 200, body, { ...pay, client_id: 'third-party-app' }],
  ] as const) assert.equal(await accepts(st, content, p), false, `Auth's answer is not enough: ${label}`);
  assert.equal(await accepts(200, body, { ...pay, aud: ['authenticated'] }), true, 'aud as an array that holds authenticated');
  for (const t of [stale.token, capped.token, renewedToken, pinned.token, readOnly.token]) assert.equal(await supabaseSignOut(cfg(), t), true);
  // Only core_reader runs the session reader (EXECUTE, no grant option); nobody else, PUBLIC included.
  const acl = await admin.sql(`select a.grantee::regrole::text as grantee, a.privilege_type as privilege, a.is_grantable as grantable from pg_catalog.pg_proc p, pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a where p.oid = '${GI_BRANDING_SCHEMA}.session_user_id()'::regprocedure and a.grantee <> p.proowner`);
  assert.deepEqual(acl, [{ grantee: 'gi_branding_core_reader', privilege: 'EXECUTE', grantable: false }]);
  // Neither the API role nor the runtime role reads the sessions, calls the session reader, reaches the http extension
  // (outbound requests) or reads or writes the verification cache and the Auth endpoint.
  for (const asRuntime of [false, true]) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      if (asRuntime) await c.query(`set local role ${RUNTIME}`);
      for (const sql of ['select 1 from auth.sessions limit 1', `select ${GI_BRANDING_SCHEMA}.session_user_id()`, "select gi_branding_private.http_get('http://127.0.0.1:9')", "select gi_branding_private.auth_accepts(200, '{}', '{}')",
        'select 1 from gi_branding_private.verified_token limit 1', 'select 1 from gi_branding_private.auth_endpoint limit 1',
        "insert into gi_branding_private.verified_token values ('\\x00', gen_random_uuid(), gen_random_uuid(), now() + interval '1 hour')"]) {
        await c.query('savepoint probe');
        await assert.rejects(c.query(sql), /permission denied/, `${asRuntime ? RUNTIME : 'gi_branding_api'}: ${sql}`);
        await c.query('rollback to savepoint probe');
      }
    } finally { await c.query('rollback').catch(() => {}); c.release(); }
  }
});

test(`[G07][${target}] draft, preview, publish, contrast rejection, rollback and audit; RLS refuses forged actors`, async () => {
  const a = await login('admin.a');
  const viewer = await login('viewer.a');
  const b = await login('admin.b');
  const outsider = await login('outsider');
  const svc = a.service();
  const start = (await svc.history(a.actor(A), A)).pointer?.activeRevision ?? null;
  const d1 = await svc.saveDraft(a.actor(A), spec(A, { seedSrgb: '#0b62c4' }));
  const preview = await svc.preview(a.actor(A), A, d1.draftId);
  assert.equal(preview.ok, true);
  assert.equal((await svc.history(a.actor(A), A)).pointer?.activeRevision ?? null, start, 'preview publishes nothing');
  const r1 = await svc.publish(a.actor(A), A, d1.draftId, start);
  const d2 = await svc.saveDraft(a.actor(A), spec(A, { seedSrgb: '#7a3fb0' }));
  const r2 = await svc.publish(a.actor(A), A, d2.draftId, r1.revision);
  assert.equal((await viewer.service().active(viewer.actor(A), A))?.revision, r2.revision);
  // Contrast: white text on a light yellow primary fails 4.5:1 and is rejected, audited, and changes nothing.
  const bad = await svc.saveDraft(a.actor(A), spec(A, { seedSrgb: '#ffd54d', primaryOn: { light: { tone: '300', foreground: 'light' } } } as Partial<ThemeSpecV1['brand']>));
  assert.ok((await svc.preview(a.actor(A), A, bad.draftId)).errors.some((e) => e.code === 'CONTRAST_FAILED'));
  assert.equal((await svc.publish(a.actor(A), A, bad.draftId, r2.revision).catch((e) => e)).code, 'COMPILE_FAILED');
  // Restore the previous revision by pointer; a stale expectation is a conflict.
  assert.equal(await code(svc.rollback(a.actor(A), A, r1.revision, r1.revision)), 'REVISION_CONFLICT');
  assert.deepEqual(await svc.rollback(a.actor(A), A, r1.revision, r2.revision), { activeRevision: r1.revision, previousRevision: r2.revision });
  assert.equal((await viewer.service().active(viewer.actor(A), A))?.revision, r1.revision);
  const h = await svc.history(a.actor(A), A);
  assert.deepEqual(h.audit.slice(-4).map((e) => e.action), ['draft.save', 'preview', 'publish.rejected', 'rollback']);
  for (const action of ['draft.save', 'preview', 'publish', 'publish.rejected', 'rollback']) assert.ok(h.audit.some((e) => e.action === action), `audit ${action}`);
  assert.ok(h.audit.every((e) => e.tenantId === A));
  // The viewer, told by a forged actor that it is an admin: the database refuses the write.
  await assert.rejects(viewer.service().saveDraft(viewer.actor(A, [ADMIN_ROLE]), spec(A)), /row-level security/);
  // Tenant B's admin, forged as an admin of A, cannot write A's brand either.
  await assert.rejects(b.service().saveDraft(b.actor(A, [ADMIN_ROLE]), spec(A)), /row-level security/);
  // Bypassing the service: a row whose tenant is not the session's tenant, or a tenant the user is not a member of.
  const claimsA = supabaseClaims(a.user);
  for (const [sessionTenant, rowTenant] of [[A, B], [B, B]]) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('select set_config($1, $2, true), set_config($3, $4, true), set_config($5, $6, true)', ['app.tenant_id', sessionTenant, 'request.jwt.claims', JSON.stringify(claimsA), ACCESS_TOKEN_SETTING, a.token]);
      await c.query(`set local role ${RUNTIME}`);
      await assert.rejects(c.query(`insert into ${GI_BRANDING_SCHEMA}.theme_draft (id, tenant_id, spec, created_by) values (gen_random_uuid(), $1, '{}', $2)`, [rowTenant, a.user.email]), /row-level security/, `session ${sessionTenant} row ${rowTenant}`);
    } finally { await c.query('rollback').catch(() => {}); c.release(); }
  }
  // gi-core/010: the actor is the verified user, not free text. A's real admin, bypassing the service by SQL in its own
  // tenant: another user's email, a made-up name or nothing in created_by, updated_by or the audit's actor is refused;
  // A's own email or user id is accepted. A logo row must point at its own tenant's object for its own asset.
  const actorTry = async (sql: string, params: unknown[]) => {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('select set_config($1, $2, true), set_config($3, $4, true), set_config($5, $6, true)', ['app.tenant_id', A, 'request.jwt.claims', JSON.stringify(claimsA), ACCESS_TOKEN_SETTING, a.token]);
      await c.query(`set local role ${RUNTIME}`);
      return await c.query(sql, params).then(() => 'ok', (e) => String(e.message));
    } finally { await c.query('rollback').catch(() => {}); c.release(); }
  };
  const actorSeq = async (steps: [string, unknown[]][]) => {
    const c = await pool.connect();
    const out: string[] = [];
    try {
      await c.query('begin');
      await c.query('select set_config($1, $2, true), set_config($3, $4, true), set_config($5, $6, true)', ['app.tenant_id', A, 'request.jwt.claims', JSON.stringify(claimsA), ACCESS_TOKEN_SETTING, a.token]);
      await c.query(`set local role ${RUNTIME}`);
      for (const [sql, params] of steps) { await c.query('savepoint s'); out.push(await c.query(sql, params).then(() => 'ok', async (e) => { await c.query('rollback to savepoint s'); return String(e.message); })); }
      return out;
    } finally { await c.query('rollback').catch(() => {}); c.release(); }
  };
  // gi-core/011: an update keeps who created the draft (another admin may edit it; the audit records who), and the
  // creator cannot be rewritten, not even to the editor's own name.
  const did = '6a0b0c1d-0000-4000-8000-0000000e3011';
  const [ins, edit, rewrite] = await actorSeq([
    [`insert into ${GI_BRANDING_SCHEMA}.theme_draft (id, tenant_id, spec, created_by) values ($1, $2, '{}', $3)`, [did, A, a.user.id]],
    [`update ${GI_BRANDING_SCHEMA}.theme_draft set spec = '{"edited":true}', updated_at = now() where id = $1`, [did]],
    [`update ${GI_BRANDING_SCHEMA}.theme_draft set created_by = $2 where id = $1`, [did, a.user.email]]]);
  assert.deepEqual([ins, edit], ['ok', 'ok'], 'insert as A, then an edit that keeps the creator');
  assert.match(rewrite!, /ACTOR: created_by cannot be rewritten/);
  // The decision itself, never NULL: a verified user without an email no longer lets any actor through (010 did).
  const matches = async (v: string | null, uid: string | null, mail: string | null) => (await admin.sql(`select gi_branding_private.actor_matches(${[v, uid, mail].map((x, i) => x === null ? (i === 1 ? 'null::uuid' : 'null') : `'${x}'${i === 1 ? '::uuid' : ''}`).join(', ')}) as ok`, { write: true }))[0].ok;
  const u0 = a.user.id;
  for (const [v, uid, mail, want, label] of [
    [u0, u0, null, true, 'its id, no email'], ['admin.b@e3-prueba.gi.example', u0, null, false, 'another email, the user has none'],
    ['x', u0, null, false, 'anything, no email'], [null, u0, 'a@x', false, 'no actor'], ['a@x', null, 'a@x', false, 'no verified user'],
    ['a@x', u0, 'a@x', true, 'its email'], ['A@X', u0, 'a@x', false, 'case differs'], ['', u0, '', false, 'empty email (gi-core/012)'],
  ] as const) assert.equal(await matches(v, uid, mail), want, `actor_matches: ${label}`);
  const draftAs = (who: string | null) => actorTry(`insert into ${GI_BRANDING_SCHEMA}.theme_draft (id, tenant_id, spec, created_by) values (gen_random_uuid(), $1, '{}', $2)`, [A, who]);
  for (const who of [b.user.email!, 'someone-else@e3-prueba.gi.example', 'forged', b.user.id]) assert.match(await draftAs(who), /ACTOR: created_by must name the verified user/, `created_by ${who}`);
  assert.match(await draftAs(null), /ACTOR|null value/, 'no created_by');
  assert.equal(await draftAs(a.user.email!), 'ok', 'A\'s own email');
  assert.equal(await draftAs(a.user.id), 'ok', 'A\'s own user id');
  assert.match(await actorTry(`insert into ${GI_BRANDING_SCHEMA}.theme_audit (tenant_id, actor, action) values ($1, $2, 'preview')`, [A, b.user.email]), /ACTOR: actor must name the verified user/, 'audit actor');
  assert.equal(await actorTry(`insert into ${GI_BRANDING_SCHEMA}.theme_audit (tenant_id, actor, action) values ($1, $2, 'preview')`, [A, a.user.email]), 'ok', 'audit as A');
  assert.match(await actorTry(`update ${GI_BRANDING_SCHEMA}.tenant_theme_pointer set updated_by = $1`, [b.user.email]), /ACTOR: updated_by must name the verified user/, 'pointer updated_by');
  const hash = 'a'.repeat(64);
  assert.match(await actorTry(`insert into ${GI_BRANDING_SCHEMA}.theme_asset (tenant_id, asset_id, media_type, bytes, storage_path, created_by) values ($1, $2, 'image/png', 10, $3, $4)`, [A, hash, `${B}/${hash}.png`, a.user.email]), /theme_asset_storage_path_bound/, 'a logo row of A pointing at B\'s object');
  assert.match(await actorTry(`insert into ${GI_BRANDING_SCHEMA}.theme_asset (tenant_id, asset_id, media_type, bytes, storage_path, created_by) values ($1, $2, 'image/png', 10, $3, $4)`, [A, hash, `${A}/${'b'.repeat(64)}.png`, a.user.email]), /theme_asset_storage_path_bound/, 'another asset\'s object');
  assert.equal(await actorTry(`insert into ${GI_BRANDING_SCHEMA}.theme_asset (tenant_id, asset_id, media_type, bytes, storage_path, created_by) values ($1, $2, 'image/png', 10, $3, $4)`, [A, hash, `${A}/${hash}.png`, a.user.email]), 'ok', 'its own object');
  // Tenant B's admin and an outsider, both forged as admins of A: the database shows them nothing of A.
  for (const who of [b, outsider]) {
    const forged = who.actor(A, [ADMIN_ROLE]);
    assert.equal(await who.service().active(forged, A), undefined);
    assert.deepEqual((await who.service().history(forged, A)).revisions, []);
    assert.equal(await code(who.service().rollback(forged, A, r2.revision, r1.revision)), 'NOT_FOUND');
  }
  // B publishes its own brand independently; A is unchanged.
  const bStart = (await b.service().history(b.actor(B), B)).pointer?.activeRevision ?? null;
  const db1 = await b.service().saveDraft(b.actor(B), spec(B, { seedSrgb: '#0d7a72' }));
  const rb = await b.service().publish(b.actor(B), B, db1.draftId, bStart);
  assert.equal((await b.service().active(b.actor(B), B))?.manifest.tenantId, B);
  assert.equal((await viewer.service().active(viewer.actor(A), A))?.revision, r1.revision);
  assert.equal(await a.service().active(a.actor(B, [ADMIN_ROLE]), B), undefined, `A's admin sees nothing of B (r${rb.revision})`);
});

test(`[G04][G07][${target}] a revision written by direct SQL (API password + a real admin token) is not served, activated or rolled back to`, async () => {
  const a = await login('admin.a');
  // Everything in one transaction on one connection, rolled back at the end: published rows are immutable, and a
  // forgery must not stay in a shared database. The repository only issues SQL as the runtime role: no service check.
  const c = await pool.connect();
  const on = { async query<T>(sql: string, params?: unknown[]) { const r = await c.query(sql, params); return { rows: r.rows as T[], affectedRows: r.rowCount ?? undefined }; } };
  const pinned = { ...on, async transaction<T>(fn: (tx: typeof on) => Promise<T>) {
    await c.query('savepoint t');
    try { const out = await fn(on); await c.query('release savepoint t'); return out; } catch (e) { await c.query('rollback to savepoint t'); throw e; }
  } };
  let n = 0;
  let broken = false;
  try {
    await c.query('begin');
    const repo = postgresRepository(pinned, { role: RUNTIME, jwtClaims: supabaseClaims(a.user), schema: GI_BRANDING_SCHEMA, accessToken: a.token });
    const withheld: string[] = [];
    const svc = createBrandingService({ repository: repo, catalog, blobs: supabaseStorageBlobs(cfg(), a.token, BUCKET), onUnverified: (t, r, why) => withheld.push(`${t}/${r}: ${why}`) });
    const active = (await svc.history(a.actor(A), A)).pointer?.activeRevision;
    assert.ok(active, 'a genuine active revision (published by the previous test)');
    assert.ok(await svc.active(a.actor(A), A), 'the genuine active revision verifies');
    const passing = await svc.preview(a.actor(A), A, (await svc.saveDraft(a.actor(A), spec(A, { seedSrgb: '#0b62c4', radiusPreset: 'subtle' }))).draftId);
    n = passing.manifest!.brandRevision;
    const yellow = { ...spec(A, { seedSrgb: '#ffd54d', primaryOn: { light: { tone: '300', foreground: 'light' } } } as Partial<ThemeSpecV1['brand']>), revision: n };
    await repo.withTenant(A, async (tx) => {
      await tx.insertRevision({ tenantId: A, revision: n, spec: yellow, manifest: passing.manifest!, createdBy: a.user.email! }, Object.values(passing.manifest!.artifacts).map((x) => ({ path: x.path, mediaType: x.mediaType, sha256: x.sha256, bytes: x.bytes, content: passing.files[x.path]! })));
      await tx.setPointer(n, active, a.user.email!);
    });
    // The database accepts it (it cannot compile); the service does not serve it.
    assert.equal((await svc.history(a.actor(A), A)).pointer?.activeRevision, n, 'the forged revision is the active pointer in the database');
    assert.equal(await svc.active(a.actor(A), A), undefined, 'not served: the consumer falls back to the GI base theme');
    for (const x of Object.values(passing.manifest!.artifacts)) assert.equal(await svc.artifact(a.actor(A), A, n, x.path), undefined, x.path);
    assert.equal(await code(svc.rollback(a.actor(A), A, n, n)), 'COMPILE_FAILED', 'no rollback to it');
    assert.ok(withheld.some((w) => w.startsWith(`${A}/${n}: `) && /CONTRAST_FAILED/.test(w)), withheld.join('; '));
    // The genuine revision is restored and served again.
    assert.deepEqual(await svc.rollback(a.actor(A), A, active, n), { activeRevision: active, previousRevision: n });
    assert.equal((await svc.active(a.actor(A), A))?.revision, active);
  } finally {
    await c.query('rollback').catch(() => { broken = true; });
    c.release(broken);
  }
  // Nothing of the forgery stays: the shared database has no revision n and the genuine pointer is unchanged.
  assert.equal(broken, false, 'the forgery was rolled back');
  assert.ok(!(await a.service().history(a.actor(A), A)).revisions.some((r) => r.revision === n), `no revision ${n} left`);
});

test(`[G07][${target}] logos: private bucket, read by members, written by branding:manage, isolated by tenant`, async () => {
  const a = await login('admin.a');
  const viewer = await login('viewer.a');
  const b = await login('admin.b');
  const logo = svg(`Logo ficticio prueba E3 ${Date.now()}`);
  const up = await a.service().uploadAsset(a.actor(A), A, logo, 'image/svg+xml');
  const path = `${A}/${up.assetId}.svg`;
  assert.deepEqual(Buffer.from((await supabaseStorageBlobs(cfg(), viewer.token, BUCKET).get(A, path))!), Buffer.from(logo));
  assert.equal(await supabaseStorageBlobs(cfg(), b.token, BUCKET).get(A, path), undefined);
  assert.ok(!(await fetch(`${keys.url}/storage/v1/object/public/${BUCKET}/${path}`)).ok, 'the public URL serves nothing');
  await assert.rejects(supabaseStorageBlobs(cfg(), b.token, BUCKET).put(A, 'a'.repeat(64), 'image/svg+xml', logo), /Storage upload (400|403)/);
  await assert.rejects(supabaseStorageBlobs(cfg(), viewer.token, BUCKET).put(A, 'b'.repeat(64), 'image/svg+xml', logo), /Storage upload (400|403)/);
  const svc = a.service();
  const active = (await svc.history(a.actor(A), A)).pointer?.activeRevision ?? null;
  const { draftId } = await svc.saveDraft(a.actor(A), spec(A, { displayName: 'Tenant A (prueba E3)', logoLightAssetId: up.assetId }));
  const pub = await svc.publish(a.actor(A), A, draftId, active);
  const entry = pub.manifest.assets!['logo/light']!;
  assert.equal(entry.sha256, up.assetId);
  const served = await viewer.service().revisionAsset(viewer.actor(A), A, pub.revision, entry.path);
  assert.deepEqual(served && Buffer.from(served.content), Buffer.from(logo));
  // The revision with its logo verifies (its bytes come from Storage) and is the one served.
  assert.equal((await viewer.service().active(viewer.actor(A), A))?.revision, pub.revision);
  assert.equal(await code(b.service().saveDraft(b.actor(B), spec(B, { logoLightAssetId: up.assetId }))), 'INVALID_SPEC');
  assert.equal(await code(b.service().revisionAsset(b.actor(B), A, pub.revision, entry.path)), 'FORBIDDEN');
});

test(`[G07][${target}] PostgREST does not expose gi_branding, anonymous or signed in`, async () => {
  const a = await login('admin.a');
  for (const auth of [{}, { authorization: `Bearer ${a.token}` }]) {
    for (const table of ['theme_revision', 'theme_asset', 'gi_schema_migrations']) {
      const r = await fetch(`${keys.url}/rest/v1/${table}?select=*`, { headers: { apikey: keys.publishableKey, 'accept-profile': GI_BRANDING_SCHEMA, ...auth } });
      assert.ok(!r.ok, `${table} via REST profile ${GI_BRANDING_SCHEMA}: ${r.status}`);
    }
    const rpc = await fetch(`${keys.url}/rest/v1/rpc/my_memberships`, { method: 'POST', headers: { apikey: keys.publishableKey, 'content-profile': GI_BRANDING_SCHEMA, 'content-type': 'application/json', ...auth }, body: '{}' });
    assert.ok(!rpc.ok, `rpc my_memberships: ${rpc.status}`);
  }
});

test(`[G07][${target}] an inactive core membership loses access at once, and regains it when reactivated`, async () => {
  const viewer = await login('viewer.a');
  const before = await viewer.service().active(viewer.actor(A), A);
  assert.ok(before);
  const subject = viewer.user.id;
  const toggle = (active: boolean) => admin.sql(`update core.memberships set active = ${active} where tenant_id = '${A}' and user_id = (select id from core.user_profiles where external_subject = '${subject}')`, { write: true });
  await toggle(false);
  try {
    const again = await login('viewer.a');
    assert.deepEqual(again.memberships, []);
    assert.equal(await again.service().active(again.actor(A, []), A), undefined);
  } finally { await toggle(true); }
  assert.equal((await (await login('viewer.a')).service().active(viewer.actor(A), A))?.revision, before.revision);
});

test(`[G07][${target}] an inactive tenant, user profile or role in core revokes at once, and is restored`, async () => {
  const a = await login('admin.a');
  const subject = a.user.id;
  const cases: [string, (active: boolean) => string, 'none' | 'viewer'][] = [
    ['tenant', (v) => `update core.tenants set active = ${v} where id = '${A}'`, 'none'],
    ['user profile', (v) => `update core.user_profiles set active = ${v} where external_subject = '${subject}'`, 'none'],
    // The administration role only: the membership stays, so the user keeps reading as a viewer and cannot write.
    ['role', (v) => `update core.roles set active = ${v} where tenant_id = '${A}' and permission_codes ? 'branding:manage' and name = '${TEST_ROLE_NAMES.admin}'`, 'viewer'],
  ];
  for (const [what, set, expected] of cases) {
    await admin.sql(set(false), { write: true });
    try {
      const now = await login('admin.a');
      if (expected === 'none') {
        assert.deepEqual(now.memberships, [], what);
        assert.equal(await now.service().active(now.actor(A, [ADMIN_ROLE]), A), undefined, what);
      } else {
        assert.deepEqual(now.memberships.map((m) => m.role), ['viewer'], what);
        assert.ok(await now.service().active(now.actor(A), A), `${what}: still reads`);
      }
      await assert.rejects(now.service().saveDraft(now.actor(A, [ADMIN_ROLE]), spec(A)), /row-level security/, `${what}: no write`);
    } finally { await admin.sql(set(true), { write: true }); }
    assert.deepEqual((await login('admin.a')).memberships.map((m) => m.role), ['branding-admin'], `${what} restored`);
  }
});

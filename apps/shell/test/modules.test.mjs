// DESIGN-05: module switches, their audit, who may change them and what they protect.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createShellServer } from '../server/app.mjs';
import { createFileStore, createMemoryStore } from '../server/module-store.mjs';
import { createModuleService, loadManifests } from '../server/modules.mjs';
import { FIXTURE_SUPERADMIN, fixturesProvider } from '../server/providers.mjs';
import { fixturesReference } from '../server/reference.mjs';

const root = mkdtempSync(join(tmpdir(), 'gi-modules-'));
const dist = join(root, 'dist');
mkdirSync(dist);
writeFileSync(join(dist, 'index.html'), 'app');
const password = 'test-only-password';
const servers = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } rmSync(root, { recursive: true, force: true }); });

async function start({ store = createMemoryStore(), manifests, superadmins = [FIXTURE_SUPERADMIN], provider = fixturesProvider({ themesDir: root, password }) } = {}) {
  const server = createShellServer({ provider, reference: fixturesReference(), distDir: dist, modules: createModuleService({ store, manifests }), superadmins, log: () => {} });
  servers.push(server);
  const at = await new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));
  const call = async (path, { method = 'GET', body, cookie, headers = {} } = {}) => {
    const r = await fetch(at + path, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json() };
  };
  /** A signed-in client of one user. */
  const as = async (email) => {
    const r = await fetch(`${at}/api/shell/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const cookie = /^[^;]+/.exec(r.headers.getSetCookie()[0])[0];
    const context = async () => (await call('/api/shell/context', { cookie })).body;
    return {
      cookie, context,
      tenant: (tenantId) => call('/api/shell/tenant', { method: 'POST', body: { tenantId }, cookie }),
      countries: async () => (await call('/api/modules/countries/v1/countries', { cookie, headers: { 'x-gi-context': (await context()).contextId } })).status,
      admin: (tenant) => call(`/api/shell/admin/modules${tenant ? `?tenant=${tenant}` : ''}`, { cookie }),
      audit: () => call('/api/shell/admin/audit', { cookie }),
      change: (body, headers) => call('/api/shell/admin/modules', { method: 'POST', body, cookie, headers }),
    };
  };
  return { call, as };
}
const off = (tenantId, revision = 0) => ({ revision, moduleId: 'countries', tenantId, enabled: false });

test('[RF-4][RNF-2] only a listed superadmin reads or switches; everyone else gets no data', async () => {
  const s = await start();
  for (const path of ['/api/shell/admin/modules', '/api/shell/admin/audit']) assert.equal((await s.call(path)).status, 401, path);
  assert.equal((await s.call('/api/shell/admin/modules', { method: 'POST', body: off(null) })).status, 401);
  // A tenant's brand administrator is not a GI superadmin.
  const tenantAdmin = await s.as('admin@gi.example');
  for (const answer of [await tenantAdmin.admin('fixture-sun'), await tenantAdmin.audit(), await tenantAdmin.change(off('fixture-sun'))]) assert.deepEqual(answer, { status: 403, body: { error: 'not allowed' } });
  assert.equal((await tenantAdmin.context()).superadmin, false);
  const root = await s.as(FIXTURE_SUPERADMIN);
  assert.equal((await root.context()).superadmin, true);
  assert.equal((await root.admin()).body.revision, 0, 'the refused changes changed nothing');

  const nobody = await start({ superadmins: [] });
  assert.equal((await (await nobody.as(FIXTURE_SUPERADMIN)).admin()).status, 403, 'without configuration there is no superadmin');
});

test('[RF-4] a change needs this origin, a complete request and a module of the catalog', async () => {
  const root = await (await start()).as(FIXTURE_SUPERADMIN);
  assert.equal((await root.change(off(null), { origin: 'http://evil.example' })).status, 403);
  for (const body of [{}, { ...off(null), enabled: 'no' }, { ...off(null), tenantId: '../x' }, { ...off(null), revision: '0' }]) assert.equal((await root.change(body)).status, 400, JSON.stringify(body));
  assert.equal((await root.change({ ...off(null), moduleId: 'constructor' })).status, 404);
  assert.equal((await root.admin('..')).status, 400);
  assert.equal((await root.admin()).body.revision, 0);
});

test('[RF-3][RF-5][RF-6][RF-7] switching off in one tenant removes the module and its API there only, and back', async () => {
  const s = await start();
  const [root, user] = [await s.as(FIXTURE_SUPERADMIN), await s.as('admin@gi.example')];
  assert.equal(await user.countries(), 200);
  assert.equal((await root.change(off('fixture-teal'))).status, 200);
  assert.deepEqual((await user.context()).modules, []);
  assert.equal(await user.countries(), 403);
  await user.tenant('fixture-sun');
  assert.deepEqual((await user.context()).modules, ['countries']);
  assert.equal(await user.countries(), 200);
  assert.deepEqual((await root.admin('fixture-teal')).body.modules[0].availability, { available: false, reason: 'disabled-tenant' });
  // Off for everybody, then on again: each tenant keeps what it had.
  assert.equal((await root.change(off(null, 1))).status, 200);
  assert.equal(await user.countries(), 403);
  assert.equal((await root.change({ ...off(null, 2), enabled: true })).status, 200);
  assert.equal(await user.countries(), 200);
  await user.tenant('fixture-teal');
  assert.equal(await user.countries(), 403);
  assert.equal((await root.change({ ...off('fixture-teal', 3), enabled: true })).status, 200);
  assert.equal(await user.countries(), 200);
});

test('[RF-5] the module action is authorized for the role, not only the module', async () => {
  const [countries] = loadManifests();
  const s = await start({ manifests: [{ ...countries, actions: [{ id: 'read', roles: ['branding-admin'] }, { id: 'browse', roles: '*' }] }] });
  const user = await s.as('admin@gi.example');
  assert.equal(await user.countries(), 200);
  await user.tenant('fixture-sun');
  assert.deepEqual((await user.context()).modules, ['countries']);
  assert.equal(await user.countries(), 403);
});

test('[RF-6][RF-7] a dependent module follows its dependency without losing its own switch', async () => {
  const [countries] = loadManifests();
  const reports = { ...countries, id: 'reports', dependencies: [{ id: 'countries', minVersion: '0.1.0' }] };
  const s = await start({ manifests: [countries, reports] });
  const [root, user] = [await s.as(FIXTURE_SUPERADMIN), await s.as('admin@gi.example')];
  assert.deepEqual((await user.context()).modules, ['countries', 'reports']);
  await root.change(off('fixture-teal'));
  assert.deepEqual((await user.context()).modules, []);
  const view = (await root.admin('fixture-teal')).body.modules.find((m) => m.id === 'reports');
  assert.deepEqual([view.tenant, view.availability.reason], [true, 'dependency']);
  await root.change({ ...off('fixture-teal', 1), enabled: true });
  assert.deepEqual((await user.context()).modules, ['countries', 'reports']);
});

test('[RF-8] every change is audited with who, what and both values; repeating a value records nothing', async () => {
  const root = await (await start()).as(FIXTURE_SUPERADMIN);
  await root.change(off('fixture-sun'));
  assert.equal((await root.change(off('fixture-sun', 1))).body.revision, 1);
  await root.change(off(null, 1));
  const { entries } = (await root.audit()).body;
  assert.deepEqual(entries.map(({ at, ...e }) => e), [
    { revision: 2, actor: FIXTURE_SUPERADMIN, moduleId: 'countries', tenantId: null, before: true, after: false },
    { revision: 1, actor: FIXTURE_SUPERADMIN, moduleId: 'countries', tenantId: 'fixture-sun', before: true, after: false },
  ]);
  assert.ok(entries.every((e) => !Number.isNaN(Date.parse(e.at))));
  assert.ok(!JSON.stringify(entries).includes(password));
});

test('[RF-10] two changes from the same revision: one applies, the other is refused', async () => {
  const s = await start();
  const root = await s.as(FIXTURE_SUPERADMIN);
  const answers = await Promise.all([root.change(off('fixture-teal')), root.change(off('fixture-sun'))]);
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409]);
  assert.equal((await root.audit()).body.entries.length, 1);
});

test('[RF-9] switches and audit survive a restart; a damaged state is not replaced', async () => {
  const file = join(root, 'state', 'modules.json');
  const first = await (await start({ store: createFileStore(file) })).as(FIXTURE_SUPERADMIN);
  await first.change(off('fixture-teal'));
  const again = await start({ store: createFileStore(file, { switches: { global: { countries: false } } }) });
  const root2 = await again.as(FIXTURE_SUPERADMIN);
  assert.equal((await root2.audit()).body.entries.length, 1);
  assert.deepEqual((await root2.context()).modules, [], 'the seed does not override what was saved');
  assert.ok(!readFileSync(file, 'utf8').includes(password));
  for (const damaged of ['{', '{"revision":1}', '{"revision":0,"switches":{"global":{"countries":"yes"},"tenants":{}},"audit":[]}']) {
    writeFileSync(file, damaged);
    assert.throws(() => createFileStore(file), /damaged/, damaged);
    assert.equal(readFileSync(file, 'utf8'), damaged);
  }
});

test('[RF-9] a change that cannot be written is not applied', async () => {
  const blocker = join(root, 'blocker');
  writeFileSync(blocker, '');
  const s = await start({ store: createFileStore(join(blocker, 'modules.json')) });
  const [admin, user] = [await s.as(FIXTURE_SUPERADMIN), await s.as('admin@gi.example')];
  assert.equal((await admin.change(off(null))).status, 500);
  assert.equal(await user.countries(), 200);
  assert.equal((await admin.admin()).body.revision, 0);
});

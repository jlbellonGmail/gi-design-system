// Module manifests and availability (DESIGN-05).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCatalog, createRegistry, isCompatible, matchRoute, moduleHref, resolveModules, satisfies, type ModuleManifest, type ModuleSwitches, type ShellModule } from '../src/index.ts';

const text = { es: 'a', en: 'a' };
const manifest = (id: string, over: Partial<ModuleManifest> = {}): ModuleManifest => ({
  id, contract: '1.1', version: '1.0.0', title: text, description: text, icon: 'box',
  platforms: ['web'], dependencies: [], actions: [{ id: 'read', roles: '*' }], ...over,
});
const on: ModuleSwitches = { global: { a: true, b: true }, tenants: { t1: { a: true, b: true }, t2: { a: true, b: true } } };
const web = { tenantId: 't1', platform: 'web' as const, role: 'viewer' };

test('[RF-2] bad, incompatible, duplicate and cyclic manifests are left out and named; the rest stays', () => {
  const c = createCatalog([
    manifest('a'), manifest('a'), manifest('old', { contract: '2.0' }), { id: 'broken' }, manifest('v', { version: '1.0' }),
    manifest('x', { dependencies: [{ id: 'y', minVersion: '1.0.0' }] }), manifest('y', { dependencies: [{ id: 'x', minVersion: '1.0.0' }] }),
    manifest('z', { dependencies: [{ id: 'x', minVersion: '1.0.0' }] }),
  ]);
  assert.deepEqual(c.modules.map((m) => m.id), ['a', 'z']);
  assert.deepEqual(c.rejected.map((r) => `${r.id}:${r.reason}`).sort(), ['a:duplicate', 'broken:invalid', 'old:incompatible', 'v:invalid', 'x:cycle', 'y:cycle']);
  assert.deepEqual(resolveModules(c, { global: { z: true }, tenants: { t1: { z: true } } }, web).get('z'), { available: false, reason: 'dependency' });
});

test('[RF-2] a field of the wrong type leaves the manifest out instead of enabling or breaking anything', () => {
  const bad = [{ defaultEnabled: 'false' }, { dependencies: [{ id: 'a', minVersion: ['1.0.0'] }] }, { order: '1' }];
  const c = createCatalog(bad.map((over, i) => ({ ...manifest(`m${i}`), ...over })));
  assert.deepEqual([c.modules.length, c.rejected.map((r) => r.reason)], [0, ['invalid', 'invalid', 'invalid']]);
});

test('[RF-3] available only when enabled globally and in the tenant, on the platform and for the role', () => {
  const c = createCatalog([manifest('a', { actions: [{ id: 'read', roles: '*' }, { id: 'write', roles: ['editor'] }] }), manifest('b', { actions: [{ id: 'read', roles: ['editor'] }] })]);
  assert.deepEqual(resolveModules(c, on, web).get('a'), { available: true, actions: ['read'] });
  assert.deepEqual(resolveModules(c, on, { ...web, role: 'editor' }).get('a'), { available: true, actions: ['read', 'write'] });
  assert.deepEqual(resolveModules(c, on, web).get('b'), { available: false, reason: 'role' });
  assert.deepEqual(resolveModules(c, on, { ...web, platform: 'ios' }).get('a'), { available: false, reason: 'platform' });
  assert.deepEqual(resolveModules(c, { ...on, global: { a: false } }, web).get('a'), { available: false, reason: 'disabled-global' });
  assert.deepEqual(resolveModules(c, { ...on, tenants: { t1: { a: false } } }, web).get('a'), { available: false, reason: 'disabled-tenant' });
  // A module nobody has switched follows its manifest: off unless it says otherwise.
  assert.equal(resolveModules(c, { global: {}, tenants: {} }, web).get('a')!.available, false);
  assert.equal(resolveModules(createCatalog([manifest('a', { defaultEnabled: true })]), { global: {}, tenants: {} }, web).get('a')!.available, true);
  // Names of the object prototype are not switches.
  assert.equal(resolveModules(createCatalog([manifest('a')]), on, { ...web, tenantId: 'constructor' }).get('a')!.available, false);
});

test('[RF-3][RF-6][RF-7] a dependency switched off takes its dependents along and gives them back', () => {
  const c = createCatalog([manifest('a', { version: '1.4.2' }), manifest('b', { dependencies: [{ id: 'a', minVersion: '1.2.0' }] })]);
  assert.equal(resolveModules(c, on, web).get('b')!.available, true);
  const off = { ...on, tenants: { ...on.tenants, t1: { a: false, b: true } } };
  assert.deepEqual(resolveModules(c, off, web).get('b'), { available: false, reason: 'dependency' });
  assert.equal(resolveModules(c, off, { ...web, tenantId: 't2' }).get('b')!.available, true);
  assert.equal(resolveModules(c, on, web).get('b')!.available, true);
  for (const [version, min, ok] of [['1.4.2', '1.4.2', true], ['1.10.0', '1.9.9', true], ['1.1.9', '1.2.0', false], ['2.0.0', '1.0.0', false]] as const) assert.equal(satisfies(version, min), ok, `${version} ${min}`);
});

test('[RNF-4] a module written for contract 1.0 is still accepted', () => {
  assert.equal(isCompatible('1.0'), true);
  assert.equal(createCatalog([manifest('a', { contract: '1.0' })]).modules.length, 1);
});

test('[RF-1] a manifest declares no route: it is /m/<id>, and its shortcuts stay inside', () => {
  const [m] = createCatalog([manifest('a', { shortcuts: [{ path: '', title: text }, { path: '?status=all', title: text }, { path: 'x/y', title: text }] })]).modules;
  for (const s of m!.shortcuts!) {
    const url = new URL(moduleHref(m!.id, s.path), 'http://shell.example');
    const route = matchRoute(url.pathname);
    assert.deepEqual([route.name, route.name === 'module' && route.moduleId], ['module', 'a']);
  }
});

test('[RF-1][RF-2] a shortcut that leads out of its module leaves the manifest and the module out', () => {
  for (const path of ['../x', '..', '../../admin/modules', '%2e%2e/x', '.%2E/x', 'x/../../b', '..\\b', '.\t./b']) {
    const candidate = manifest('a', { shortcuts: [{ path, title: text }] });
    assert.deepEqual(createCatalog([candidate]).rejected, [{ id: 'a', reason: 'invalid' }], path);
    const registry = createRegistry([{ ...candidate, load: async () => ({ mount: () => ({ dispose() {} }) }) } as unknown as ShellModule]);
    assert.deepEqual(registry.rejected, [{ id: 'a', reason: 'invalid' }], path);
  }
});

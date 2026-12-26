import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHELL_CONTRACT_VERSION, createRegistry, isCompatible, matchRoute, moduleHref, mountExtensions, navigation, safeReturnPath, type ShellExtension, type ShellModule } from '@gi/shell';

const text = (s: string) => ({ es: s, en: `${s}-en` });
const module = (id: string, extra: Partial<ShellModule> = {}): ShellModule => ({
  id, contract: SHELL_CONTRACT_VERSION, version: '1.0.0', title: text(id), description: text(id), icon: 'box',
  load: async () => ({ mount: () => ({ dispose() {} }) }), ...extra,
});

test('registry keeps valid modules and reports the rest without stopping', () => {
  const r = createRegistry([
    module('countries', { order: 2 }), module('alpha', { order: 1 }), module('countries'),
    module('next', { contract: '2.0' }), module('Bad Id'), module('noload', { load: undefined as never }),
  ]);
  assert.deepEqual(r.modules.map((m) => m.id), ['alpha', 'countries']);
  assert.deepEqual(r.rejected.map((x) => `${x.id}:${x.reason}`), ['countries:duplicate', 'next:incompatible', 'Bad Id:invalid', 'noload:invalid']);
});

test('only granted modules appear, and navigation is localized', () => {
  const r = createRegistry([module('countries'), module('other')]);
  assert.deepEqual(r.available(['countries', 'unknown']).map((m) => m.id), ['countries']);
  assert.deepEqual(r.available([]), []);
  assert.deepEqual(navigation(r.available(['countries']), 'en'), [{ id: 'countries', href: '/m/countries', label: 'countries-en', icon: 'box' }]);
});

test('contract compatibility is by major version', () => {
  assert.equal(isCompatible('1.7'), true);
  for (const v of ['2.0', '0.9', '1', '^1.0', undefined]) assert.equal(isCompatible(v), false, String(v));
});

test('routes', () => {
  assert.deepEqual(matchRoute('/'), { name: 'home' });
  assert.deepEqual(matchRoute('/m/countries'), { name: 'module', moduleId: 'countries', subpath: '' });
  assert.deepEqual(matchRoute('/m/countries/a/b/'), { name: 'module', moduleId: 'countries', subpath: 'a/b' });
  for (const p of ['/x', '/m/', '/m/Countries', '/m/../etc']) assert.deepEqual(matchRoute(p), { name: 'not-found' }, p);
  assert.equal(moduleHref('countries'), '/m/countries');
  assert.equal(moduleHref('countries', '?status=all'), '/m/countries?status=all');
  assert.equal(moduleHref('countries', 'x'), '/m/countries/x');
});

test('the return path after sign-in never leaves the origin', () => {
  assert.equal(safeReturnPath('/m/countries?status=all&q=per%C3%BA'), '/m/countries?status=all&q=per%C3%BA');
  assert.equal(safeReturnPath('/m/countries?q=a*b!(1)'), '/m/countries?q=a*b!(1)');
  for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', '', null, undefined, '/a\nb', '/ x']) assert.equal(safeReturnPath(bad), '/', String(bad));
});

test('a failing or incompatible extension is isolated from the others', async () => {
  const removed: string[] = [];
  const disposed: string[] = [];
  let n = 0;
  const host = () => { const id = `h${n++}`; return { remove: () => removed.push(id) } as unknown as HTMLElement; };
  const ok = (id: string): ShellExtension => ({ id, contract: '1.0', slot: 'header', mount: () => ({ dispose: () => disposed.push(id) }) });
  const throwing: ShellExtension = { id: 'boom', contract: '1.0', slot: 'header', mount: () => { throw new Error('boom'); } };
  const rejecting: ShellExtension = { id: 'late', contract: '1.0', slot: 'header', mount: async () => { throw new Error('late'); } };
  const old: ShellExtension = { ...ok('old'), contract: '2.0' };
  const other: ShellExtension = { ...ok('other-slot'), slot: 'home' };
  const x = await mountExtensions([ok('a'), throwing, rejecting, old, other, ok('b')], 'header', host, { locale: 'es', signal: new AbortController().signal });
  assert.deepEqual(x.failed, ['boom', 'late', 'old']);
  x.dispose();
  assert.deepEqual(disposed, ['a', 'b']);
  assert.equal(removed.length, 4);
});

test('a module with a broken shortcut is left out instead of breaking the home page', () => {
  const registry = createRegistry([module('good', { shortcuts: [{ path: '', title: text('all') }] }), module('bad', { shortcuts: [{ path: '' } as never] })]);
  assert.deepEqual(registry.modules.map((m) => m.id), ['good']);
  assert.deepEqual(registry.rejected, [{ id: 'bad', reason: 'invalid' }]);
});

// Resolver Module 2025.10. Titles carry normative statement ids (see contracts/dtcg-conformance-matrix.json).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DtcgError } from '../src/diagnostics.ts';
import { mediaTypeFor } from '../src/io.ts';
import { loadResolver, permutations, resolve, validateInputs } from '../src/resolver.ts';
import { srgb } from './helpers.ts';

const num = (v: number) => ({ $type: 'number', $value: v });
const doc = (extra: Record<string, unknown> = {}) => ({
  version: '2025.10',
  sets: { base: { description: 'base', sources: [{ a: num(1), b: num(1) }, { b: num(2) }] } },
  modifiers: {
    theme: { description: 'scheme', contexts: { light: [{ c: num(10) }], dark: [{ c: num(20) }, { $ref: '#/sets/base' }] }, default: 'light' },
    size: { contexts: { small: [{ s: num(1) }], large: [{ s: num(2) }] } },
  },
  resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/theme' }, { $ref: '#/modifiers/size' }],
  ...extra,
});
const codes = async (d: unknown) => (await loadResolver(d as never)).diagnostics.filter((x) => x.severity === 'error').map((x) => x.code);
const inputCodes = async (inputs: unknown) => validateInputs(await loadResolver(doc()), inputs).diagnostics.map((x) => x.code);

test('[RES.x3-1-format.1][RES.x3-1-format.2] resolver documents are strict JSON (JSONC/JSON5 not accepted)', async () => {
  assert.deepEqual(await codes('{"version": "2025.10", // comment\n "resolutionOrder": []}'), ['INVALID_JSON']);
});

test('[RES.x3-3-mime-type.1][RES.x3-2-file-extension.1] resolver documents are served as application/json under *.resolver.json', () => {
  assert.equal(mediaTypeFor('gi.resolver.json'), 'application/json');
});

test('[RES.x4-1-1-name.1][RES.x4-1-3-description.1][RES.x4-1-2-version.1] name/description are optional; version must be 2025.10', async () => {
  const l = await loadResolver(doc({ name: 'GI', description: 'themes' }));
  assert.ok(l.ok);
  assert.equal(l.name, 'GI');
  assert.deepEqual(await codes(doc({ version: '2026.01' })), ['RESOLVER_VERSION']);
  const { version: _v, ...noVersion } = doc();
  assert.deepEqual(await codes(noVersion), ['RESOLVER_VERSION']);
});

test('[RES.x4-1-4-sets.1][RES.x4-1-4-sets.2][RES.x4-1-4-sets.3] sets hold sources merged in array order (last wins)', async () => {
  const r = resolve(await loadResolver(doc()), { size: 'small' });
  assert.equal(r.tokens.get('b')!.value, 2);
  assert.deepEqual(await codes(doc({ sets: { base: { description: 'no sources' } } })), ['RESOLVER_INVALID']);
});

test('[RES.x4-1-5-1-contexts.1][RES.x4-1-5-1-contexts.2][RES.x4-1-5-2-description.1] contexts map to source arrays; zero or one context is an error', async () => {
  assert.ok((await codes(doc({ modifiers: { m: { contexts: {} } }, resolutionOrder: [{ $ref: '#/modifiers/m' }] }))).includes('RESOLVER_INVALID'));
  assert.ok((await codes(doc({ modifiers: { m: { contexts: { only: [] } } }, resolutionOrder: [{ $ref: '#/modifiers/m' }] }))).includes('RESOLVER_INVALID'));
  assert.ok((await codes(doc({ modifiers: { m: { contexts: { a: {}, b: [] } } }, resolutionOrder: [{ $ref: '#/modifiers/m' }] }))).includes('RESOLVER_INVALID'));
});

test('[RES.x4-1-5-1-contexts.3][RES.x6-2-ordering.1] context sources and resolutionOrder are applied in order; later occurrences win', async () => {
  const l = await loadResolver(doc());
  // dark = [{c: 20}, base set]: base does not declare c, so c stays 20; base re-applied keeps b = 2.
  const dark = resolve(l, { theme: 'dark', size: 'large' });
  assert.deepEqual([dark.tokens.get('c')!.value, dark.tokens.get('b')!.value, dark.tokens.get('s')!.value], [20, 2, 2]);
  const reordered = await loadResolver({ version: '2025.10', sets: { x: { sources: [{ v: num(1) }] }, y: { sources: [{ v: num(2) }] } }, resolutionOrder: [{ $ref: '#/sets/y' }, { $ref: '#/sets/x' }] });
  assert.equal(resolve(reordered).tokens.get('v')!.value, 1);
});

test('[RES.x4-1-5-1-contexts.4][RES.x4-2-1-invalid-pointers.1][RES.x4-2-1-invalid-pointers.2][RES.x4-2-1-invalid-pointers.4] contexts may reference sets but never modifiers', async () => {
  const l = await loadResolver(doc());
  assert.ok(l.ok);
  const bad = doc();
  (bad.modifiers as Record<string, { contexts: Record<string, unknown[]> }>).size.contexts.small = [{ $ref: '#/modifiers/theme' }];
  assert.ok((await codes(bad)).includes('RESOLVER_POINTER'));
  assert.ok((await codes(doc({ sets: { base: { sources: [{ $ref: '#/modifiers/theme' }] } } }))).includes('RESOLVER_POINTER'));
});

test('[RES.x4-1-5-3-default.1][RES.x5-inputs.1][RES.x5-inputs.3] defaults fill missing inputs; a modifier without default needs an input', async () => {
  assert.deepEqual(await inputCodes({}), ['INPUT_MISSING']);
  assert.deepEqual(await inputCodes({ size: 'small' }), []);
  assert.deepEqual((await codes(doc({ modifiers: { m: { contexts: { a: [], b: [] }, default: 'c' } }, resolutionOrder: [{ $ref: '#/modifiers/m' }] }))), ['RESOLVER_INVALID']);
});

test('[RES.x4-1-6-1-inline-sets-and-modifiers.1][RES.x4-1-6-1-inline-sets-and-modifiers.2][RES.x4-1-6-1-inline-sets-and-modifiers.3][RES.x4-1-6-1-inline-sets-and-modifiers.4] inline items need a unique name and type', async () => {
  const inline = { version: '2025.10', resolutionOrder: [{ type: 'set', name: 'a', sources: [{ x: num(1) }] }, { type: 'modifier', name: 'm', contexts: { on: [{ x: num(2) }], off: [] }, default: 'off' }] };
  const l = await loadResolver(inline);
  assert.ok(l.ok, JSON.stringify(l.diagnostics));
  assert.equal(resolve(l, { m: 'on' }).tokens.get('x')!.value, 2);
  assert.deepEqual(await codes({ ...inline, resolutionOrder: [{ type: 'set', sources: [] }] }), ['RESOLVER_NAME']);
  assert.deepEqual(await codes({ ...inline, resolutionOrder: [{ name: 'a', sources: [] }] }), ['RESOLVER_INVALID']);
  assert.deepEqual(await codes({ ...inline, resolutionOrder: [{ type: 'set', name: 'a', sources: [] }, { type: 'set', name: 'a', sources: [] }] }), ['RESOLVER_NAME']);
  assert.deepEqual(await codes(doc({ resolutionOrder: [{ $ref: '#/sets/base' }, { type: 'set', name: 'base', sources: [] }] })), ['RESOLVER_NAME']);
});

test('[RES.x4-1-6-1-inline-sets-and-modifiers.5][RES.x4-2-1-invalid-pointers.3] nothing may point into resolutionOrder', async () => {
  const d = { version: '2025.10', sets: { s: { sources: [{ $ref: '#/resolutionOrder/1' }] } }, resolutionOrder: [{ $ref: '#/sets/s' }, { type: 'set', name: 'i', sources: [] }] };
  assert.deepEqual(await codes(d), ['RESOLVER_POINTER']);
});

test('[RES.x4-2-reference-objects.1][RES.x4-2-reference-objects.2][RES.x4-2-reference-objects.4] reference objects: same-document pointers resolve; external ones need an authorized loader', async () => {
  const d = { version: '2025.10', $defs: { shared: { z: num(9) } }, sets: { s: { sources: [{ $ref: '#/$defs/shared' }, { $ref: 'colors.tokens.json' }] } }, resolutionOrder: [{ $ref: '#/sets/s' }] };
  assert.deepEqual(await codes(d), ['RESOLVER_LOAD']);
  const files: Record<string, unknown> = { 'https://catalog.invalid/gi/colors.tokens.json': { red: { $type: 'color', $value: srgb(1, 0, 0) } } };
  const opts = { baseUrl: new URL('https://catalog.invalid/gi/gi.resolver.json'), loadDocument: async (u: URL) => files[u.href] as never, isAllowed: (u: URL) => u.href.startsWith('https://catalog.invalid/gi/') };
  const l = await loadResolver(d, opts);
  assert.ok(l.ok, JSON.stringify(l.diagnostics));
  const r = resolve(l);
  assert.deepEqual([r.tokens.get('z')!.value, r.tokens.get('red')!.type], [9, 'color']);
  const forbidden = await loadResolver({ ...d, sets: { s: { sources: [{ $ref: 'https://elsewhere.invalid/x.tokens.json' }] } } }, opts);
  assert.deepEqual(forbidden.diagnostics.map((x) => x.code), ['RESOLVER_FORBIDDEN_SOURCE']);
});

test('[RES.x4-2-reference-objects.3] reference objects must not be circular or point at a parent', async () => {
  const cyc = { version: '2025.10', sets: { a: { sources: [{ $ref: '#/sets/b' }] }, b: { sources: [{ $ref: '#/sets/a' }] } }, resolutionOrder: [{ $ref: '#/sets/a' }] };
  assert.ok((await codes(cyc)).includes('RESOLVER_CYCLE'));
  assert.ok((await codes({ version: '2025.10', sets: { a: { sources: [{ $ref: '#/sets/a' }] } }, resolutionOrder: [{ $ref: '#/sets/a' }] })).includes('RESOLVER_CYCLE'));
  assert.ok((await codes({ version: '2025.10', sets: { a: { sources: [{ $ref: '#/sets' }] } }, resolutionOrder: [{ $ref: '#/sets/a' }] })).includes('RESOLVER_CYCLE'));
});

test('[RES.x4-2-2-extending.1][RES.x4-2-2-extending.2] keys alongside $ref override the target shallowly', async () => {
  const d = { version: '2025.10', $defs: { t: { g: { $type: 'number', a: { $value: 1 }, b: { $value: 2 } }, h: num(5) } }, sets: { s: { sources: [{ $ref: '#/$defs/t', g: { $type: 'number', a: { $value: 10 } } }] } }, resolutionOrder: [{ $ref: '#/sets/s' }] };
  const r = resolve(await loadResolver(d));
  assert.equal(r.tokens.get('g.a')!.value, 10);
  assert.equal(r.tokens.has('g.b'), false, 'objects alongside $ref replace, they are not merged');
  assert.equal(r.tokens.get('h')!.value, 5);
});

test('[RES.x4-3-extensions.1][RES.x4-3-extensions.2][RES.x8-conformance.2] $extensions on sets/modifiers; token properties survive resolution', async () => {
  const ext = { 'org.gi.design': { owner: 'foundation' } };
  const d = { version: '2025.10', sets: { s: { $extensions: ext, sources: [{ a: { ...num(1), $extensions: ext, $description: 'kept' } }] } }, resolutionOrder: [{ $ref: '#/sets/s' }] };
  const r = resolve(await loadResolver(d));
  assert.deepEqual(r.tokens.get('a')!.extensions, ext);
  assert.equal(r.tokens.get('a')!.description, 'kept');
  assert.deepEqual(await codes({ ...d, sets: { s: { $extensions: 'x', sources: [] } } }), ['RESOLVER_INVALID']);
});

test('[RES.x4-4-schema.1][RES.x4-5-defs.1] $schema and $defs are accepted without errors', async () => {
  assert.deepEqual(await codes(doc({ $schema: 'https://www.designtokens.org/schemas/2025.10/resolver.json', $defs: { unused: { anything: true } } })), []);
});

test('[RES.x5-inputs.2][RES.x5-2-enforcing-strings.1] inputs are a JSON object of strings', async () => {
  assert.deepEqual(await inputCodes('dark'), ['INPUT_INVALID']);
  assert.deepEqual(await inputCodes({ size: 'small', theme: true }), ['INPUT_INVALID']);
  assert.deepEqual(await inputCodes({ size: 100 }), ['INPUT_INVALID']);
});

test('[RES.x5-1-case-sensitivity.1] inputs match modifiers and contexts case-insensitively', async () => {
  const v = validateInputs(await loadResolver(doc()), { THEME: 'Dark', Size: 'LARGE' });
  assert.deepEqual(v.inputs, { theme: 'dark', size: 'large' });
});

test('[RES.x6-resolution-logic.1][RES.x6-1-input-validation.1][RES.x8-conformance.2] input validation reports every problem before resolving', async () => {
  assert.deepEqual((await inputCodes({ theme: 'blue', foo: 'x' })).sort(), ['INPUT_MISSING', 'INPUT_UNKNOWN_CONTEXT', 'INPUT_UNKNOWN_MODIFIER']);
  await assert.rejects(async () => resolve(await loadResolver(doc()), { theme: 'blue' }), DtcgError);
});

test('[RES.x6-3-aliases.1][RES.x8-conformance.2] aliases resolve only against the final flattened structure', async () => {
  const d = {
    version: '2025.10',
    sets: { base: { sources: [{ brand: { $type: 'color', $value: srgb(1, 0, 0) }, action: { $type: 'color', $value: '{brand}' } }] } },
    modifiers: { tenant: { contexts: { gi: [], other: [{ brand: { $type: 'color', $value: srgb(0, 0, 1) } }] } } },
    resolutionOrder: [{ $ref: '#/sets/base' }, { $ref: '#/modifiers/tenant' }],
  };
  const l = await loadResolver(d);
  assert.deepEqual(resolve(l, { tenant: 'other' }).tokens.get('action')!.value, srgb(0, 0, 1));
  assert.deepEqual(resolve(l, { tenant: 'gi' }).tokens.get('action')!.value, srgb(1, 0, 0));
  assert.equal(permutations(l).length, 2);
  const cyc = await loadResolver({ ...d, sets: { base: { sources: [{ a: { $type: 'number', $value: '{b}' }, b: { $type: 'number', $value: '{a}' } }] } } });
  assert.ok(resolve(cyc, { tenant: 'gi' }).diagnostics.some((x) => x.code === 'REF_CYCLE'));
});

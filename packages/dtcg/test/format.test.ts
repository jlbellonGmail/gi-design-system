// Format Module 2025.10 semantics beyond schema validity. Test titles carry the normative statement ids
// they verify; scripts/conformance/check-matrix.mjs links them to contracts/dtcg-conformance-matrix.json.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dependentsOf, processTokens } from '../src/format.ts';
import {
  fetchJsonDocument, isAcceptedTokenMediaType, isTokenFileName, mediaTypeFor, stableStringify, tokenFileName,
} from '../src/io.ts';
import { errors, px, srgb, valueOf, warnings } from './helpers.ts';

test('[FMT.x4-1-media-type-mime-type.1][FMT.x4-1-media-type-mime-type.2] token files are served as application/design-tokens+json', () => {
  assert.equal(mediaTypeFor('brand.tokens.json'), 'application/design-tokens+json');
  assert.equal(mediaTypeFor('brand.tokens'), 'application/design-tokens+json');
});

test('[FMT.x4-1-media-type-mime-type.3] opening tools accept both token media types and nothing else', async () => {
  assert.ok(isAcceptedTokenMediaType('application/design-tokens+json'));
  assert.ok(isAcceptedTokenMediaType('application/json; charset=utf-8'));
  assert.ok(!isAcceptedTokenMediaType('text/plain'));
  const body = { a: { $type: 'number', $value: 1 } };
  for (const ct of ['application/design-tokens+json', 'application/json']) {
    const doc = await fetchJsonDocument(new URL('https://catalog.invalid/a.tokens.json'), (async () => new Response(JSON.stringify(body), { headers: { 'content-type': ct } })) as typeof fetch);
    assert.deepEqual(doc, body);
  }
  await assert.rejects(fetchJsonDocument(new URL('https://catalog.invalid/a'), (async () => new Response('{}', { headers: { 'content-type': 'text/html' } })) as typeof fetch));
});

test('[FMT.x4-2-file-extensions.1][FMT.x4-2-file-extensions.2] token files are recognized and saved with a recommended extension', () => {
  assert.ok(isTokenFileName('a.tokens') && isTokenFileName('a.tokens.json') && !isTokenFileName('a.json'));
  assert.equal(tokenFileName('brand'), 'brand.tokens.json');
  assert.equal(tokenFileName('brand.tokens'), 'brand.tokens');
});

test('[FMT.x5-1-name-and-value.1] names are any JSON string; invalid JSON is rejected', () => {
  assert.deepEqual(errors({ 'Ñandú gris 50%': { $type: 'number', $value: 1 }, 'a b': { $type: 'number', $value: 2 } }), []);
  assert.deepEqual(errors('{"a": {"$type": "number", "$value": 1,}}'), ['INVALID_JSON']);
});

test('[FMT.x5-1-name-and-value.3] names differing only in case produce a warning', () => {
  assert.ok(warnings({ Primary: { $type: 'number', $value: 1 }, primary: { $type: 'number', $value: 2 } }).includes('CASE_COLLISION'));
});

test('[FMT.x5-1-1-character-restrictions.1][FMT.x6-8-migration-and-compatibility.4] names must not begin with "$" (reserved properties)', () => {
  assert.deepEqual(errors({ $color: { $type: 'number', $value: 1 } }), ['UNKNOWN_PROPERTY']);
  assert.deepEqual(errors({ g: { $custom: { $type: 'number', $value: 1 } } }), ['UNKNOWN_PROPERTY']);
});

test('[FMT.x5-1-1-character-restrictions.2] names must not contain "{", "}" or "."', () => {
  for (const name of ['a{b', 'a}b', 'a.b']) assert.deepEqual(errors({ [name]: { $type: 'number', $value: 1 } }), ['INVALID_NAME'], name);
});

test('[FMT.x5-2-additional-properties.1][FMT.x5-2-1-description.1][FMT.x6-3-group-properties.1] optional properties are read and exposed', () => {
  const t = valueOf({ g: { $description: 'group', size: { $type: 'number', $value: 2, $description: 'two', $deprecated: 'use other', $extensions: { 'com.vendor': { x: 1 } } } } }, 'g.size');
  assert.equal(t.description, 'two');
  assert.equal(t.deprecated, 'use other');
  assert.deepEqual(t.extensions, { 'com.vendor': { x: 1 } });
});

test('[FMT.x5-2-1-description.6] $description must be a plain string', () => {
  assert.deepEqual(errors({ a: { $type: 'number', $value: 1, $description: { en: 'x' } } }), ['INVALID_DESCRIPTION']);
});

test('[FMT.x5-2-2-type.1] type comes from $type, else the referenced token, else the closest parent group', () => {
  const doc = {
    base: { $type: 'dimension', s: { $value: px(4) } },
    outer: { $type: 'number', inner: { $type: 'color', c: { $value: srgb(1, 0, 0) } } },
    alias: { $value: '{base.s}' },
  };
  assert.equal(valueOf(doc, 'base.s').type, 'dimension');
  assert.equal(valueOf(doc, 'outer.inner.c').type, 'color');
  assert.equal(valueOf(doc, 'alias').type, 'dimension');
});

test('[FMT.x5-2-2-type.2][FMT.x8-types.3] a token whose type cannot be determined is invalid', () => {
  assert.deepEqual(errors({ a: { $value: 1 } }), ['TYPE_UNDETERMINED']);
});

test('[FMT.x5-2-2-type.3][FMT.x3-7-group.1][FMT.x6-groups.1][FMT.x9-2-groups-versus-composite-tokens.1] types are never guessed from values or group names', () => {
  assert.deepEqual(errors({ color: { red: { $value: srgb(1, 0, 0) } } }), ['TYPE_UNDETERMINED']);
  assert.deepEqual(errors({ shadow: { s: { $value: { color: srgb(0, 0, 0), offsetX: px(0), offsetY: px(0), blur: px(0), spread: px(0) } } } }), ['TYPE_UNDETERMINED']);
});

test('[FMT.x5-2-2-type.4] $type values are case-sensitive and from the spec', () => {
  assert.deepEqual(errors({ a: { $type: 'Color', $value: srgb(0, 0, 0) } }), ['INVALID_TYPE', 'TYPE_UNDETERMINED']);
  assert.deepEqual(errors({ a: { $type: 'spacing', $value: px(1) } }), ['INVALID_TYPE', 'TYPE_UNDETERMINED']);
});

test('[FMT.x5-2-3-extensions.1][FMT.x5-2-3-extensions.2] vendor keys are required; non reverse-domain keys warn', () => {
  assert.deepEqual(errors({ a: { $type: 'number', $value: 1, $extensions: 'x' } }), ['INVALID_EXTENSIONS']);
  assert.ok(warnings({ a: { $type: 'number', $value: 1, $extensions: { mytool: {} } } }).includes('INVALID_EXTENSIONS'));
  assert.deepEqual(warnings({ a: { $type: 'number', $value: 1, $extensions: { 'org.gi.design': {} } } }), []);
});

test('[FMT.x5-2-3-extensions.3][FMT.x6-3-2-extensions.1][FMT.x6-3-group-properties.2] unknown extension data is preserved through processing and saving', () => {
  const ext = { 'com.other-tool': { nested: [1, { deep: true }] } };
  const doc = { g: { $extensions: ext, a: { $type: 'number', $value: 1, $extensions: ext } } };
  const r = processTokens(doc);
  assert.deepEqual(r.tokens.get('g.a')!.extensions, ext);
  const saved = JSON.parse(stableStringify(r.document));
  assert.deepEqual(saved.g.$extensions, ext);
  assert.deepEqual(saved.g.a.$extensions, ext);
});

test('[FMT.x5-2-3-extensions.4] extension data never changes how a value is understood', () => {
  const a = valueOf({ a: { $type: 'number', $value: 1 } }, 'a');
  const b = valueOf({ a: { $type: 'number', $value: 1, $extensions: { 'com.x': { override: 99 } } } }, 'a');
  assert.deepEqual(a.value, b.value);
});

test('[FMT.x5-2-4-deprecated.1][FMT.x6-3-1-deprecated.1] $deprecated on tokens and groups, inherited unless overridden', () => {
  const doc = { old: { $deprecated: 'phase out', a: { $type: 'number', $value: 1 }, b: { $type: 'number', $value: 2, $deprecated: false } } };
  assert.equal(valueOf(doc, 'old.a').deprecated, 'phase out');
  assert.equal(valueOf(doc, 'old.b').deprecated, false);
  assert.deepEqual(errors({ a: { $type: 'number', $value: 1, $deprecated: 1 } }), ['INVALID_DEPRECATED']);
});

test('[FMT.x6-1-group-structure.1][FMT.x6-5-empty-groups.1][FMT.x6-8-migration-and-compatibility.1] groups nest tokens and groups, and may be empty', () => {
  assert.deepEqual(errors({ a: { b: { c: { $type: 'number', $value: 1 } }, empty: {}, described: { $description: 'later' } } }), []);
});

test('[FMT.x6-1-group-structure.2] an object cannot be a token and a group', () => {
  assert.deepEqual(errors({ a: { $type: 'number', $value: 1, child: { $type: 'number', $value: 2 } } }), ['TOKEN_AND_GROUP']);
});

test('[FMT.x6-5-empty-groups.2] an object that looks like an incomplete token gets a clear message', () => {
  assert.ok(warnings({ a: { $type: 'color' } }).includes('INCOMPLETE_TOKEN'));
});

test('[FMT.x6-2-root-tokens-in-groups.1][FMT.x6-7-1-token-resolution-order.1] $root tokens; local, root, extended and nested tokens', () => {
  const doc = {
    base: { $type: 'number', $root: { $value: 1 }, a: { $value: 2 }, nested: { x: { $value: 3 } } },
    ext: { $extends: '{base}', a: { $value: 20 }, b: { $value: 30 } },
    useRoot: { $value: '{base.$root}' },
  };
  const r = processTokens(doc);
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  assert.equal(r.tokens.get('ext.$root')!.value, 1);
  assert.equal(r.tokens.get('ext.a')!.value, 20);
  assert.equal(r.tokens.get('ext.b')!.value, 30);
  assert.equal(r.tokens.get('ext.nested.x')!.value, 3);
  assert.equal(r.tokens.get('useRoot')!.value, 1);
  assert.deepEqual(errors({ ...doc, bad: { $value: '{base}' } }), ['REF_NOT_TOKEN']);
});

test('[FMT.x6-4-extending-groups.1][FMT.x6-4-6-error-conditions.1] $extends must target an existing group', () => {
  assert.deepEqual(errors({ t: { $type: 'number', $value: 1 }, g: { $extends: '{t}' } }), ['EXTENDS_TARGET_TOKEN']);
  assert.deepEqual(errors({ g: { $extends: '{missing}' } }), ['EXTENDS_UNRESOLVABLE']);
  assert.deepEqual(errors({ g: { $extends: 'missing' } }), ['EXTENDS_INVALID']);
  assert.deepEqual(errors({ base: { $type: 'number', a: { $value: 1 } }, g: { $extends: { $ref: '#/base' } } }), []);
});

test('[FMT.x6-4-4-circular-reference-prevention.1][FMT.x6-7-4-circular-reference-detection.1][FMT.x6-7-4-circular-reference-detection.2][FMT.x6-7-4-circular-reference-detection.3] $extends cycles are errors naming every group', () => {
  const r = processTokens({ a: { $extends: '{b}' }, b: { $extends: '{c}' }, c: { $extends: '{a}' } });
  const cycle = r.diagnostics.find((d) => d.code === 'EXTENDS_CYCLE');
  assert.ok(cycle);
  assert.deepEqual([...cycle.related!].sort(), ['#/a', '#/b', '#/c']);
  assert.deepEqual(errors({ a: { $extends: '{a}' } }), ['EXTENDS_CYCLE']);
  assert.deepEqual(errors({ a: { child: { $extends: '{a}' } } }), ['EXTENDS_CYCLE']);
});

test('[FMT.x6-4-7-implementation-guidance.1][FMT.x6-4-7-implementation-guidance.2][FMT.x6-4-8-relationship-to-json-schema-specifications.1][FMT.x6-4-8-relationship-to-json-schema-specifications.2] $extends deep merge: override replaces whole tokens, new paths are added, multi-level chains apply', () => {
  const doc = {
    input: { field: { width: { $type: 'dimension', $value: { value: 12, unit: 'rem' } }, background: { $type: 'color', $value: srgb(1, 1, 1) } } },
    amount: { $extends: '{input}', field: { width: { $type: 'dimension', $value: px(100) } } },
    l1: { $type: 'number', a: { $value: 1 }, b: { $value: 2 } },
    l2: { $extends: '{l1}', b: { $value: 20 } },
    l3: { $extends: '{l2}', c: { $value: 30 } },
  };
  const r = processTokens(doc);
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  assert.deepEqual(r.tokens.get('amount.field.width')!.value, px(100));
  assert.deepEqual(r.tokens.get('amount.field.background')!.value, srgb(1, 1, 1));
  assert.deepEqual([r.tokens.get('l3.a')!.value, r.tokens.get('l3.b')!.value, r.tokens.get('l3.c')!.value], [1, 20, 30]);
  // Local group $type is a constraint on inherited tokens too: a color inherited into a dimension group is invalid.
  assert.ok(errors({ base: { $type: 'color', p: { $value: srgb(0, 0, 1) } }, ext: { $extends: '{base}', $type: 'dimension' } }).includes('INVALID_VALUE'));
});

test('[FMT.x6-6-references-and-json-pointer-integration.1][FMT.x6-6-2-json-pointer-support.1][FMT.x7-1-2-json-pointer-syntax-required-support.1] JSON Pointer references at token and property level', () => {
  const doc = {
    base: { blue: { $type: 'color', $value: srgb(0.2, 0.4, 0.9) }, text: { $type: 'typography', $value: { fontFamily: ['Inter'], fontSize: px(16), fontWeight: 400, letterSpacing: px(0), lineHeight: 1.5 } } },
    tok: { $type: 'color', $ref: '#/base/blue/$value' },
    hue: { $type: 'number', $ref: '#/base/blue/$value/components/0' },
    derived: { $type: 'color', $value: { colorSpace: 'srgb', components: [{ $ref: '#/base/blue/$value/components/0' }, 0.5, 0.7] } },
    h1: { $type: 'typography', $value: { fontFamily: { $ref: '#/base/text/$value/fontFamily' }, fontSize: px(32), fontWeight: 700, letterSpacing: px(0), lineHeight: { $ref: '#/base/text/$value/lineHeight' } } },
    escaped: { 'a/b~c': { $type: 'number', $value: 7 } },
    viaEscape: { $type: 'number', $ref: '#/escaped/a~1b~0c/$value' },
  };
  const r = processTokens(doc);
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  assert.deepEqual(r.tokens.get('tok')!.value, srgb(0.2, 0.4, 0.9));
  assert.equal(r.tokens.get('hue')!.value, 0.2);
  assert.deepEqual((r.tokens.get('derived')!.value as { components: number[] }).components, [0.2, 0.5, 0.7]);
  assert.deepEqual((r.tokens.get('h1')!.value as { fontFamily: string[] }).fontFamily, ['Inter']);
  assert.equal(r.tokens.get('viaEscape')!.value, 7);
});

test('[FMT.x7-2-reference-resolution.1][FMT.x7-5-1-for-tool-authors.1] references are resolved for values, preserved as authored, and changes propagate', () => {
  const doc = { a: { $type: 'number', $value: 1 }, b: { $value: '{a}' }, c: { $value: '{b}' }, d: { $type: 'number', $ref: '#/a/$value' } };
  const r = processTokens(doc);
  assert.equal(r.tokens.get('c')!.value, 1);
  assert.equal(r.tokens.get('c')!.original, '{b}');
  assert.deepEqual(r.tokens.get('d')!.original, { $ref: '#/a/$value' });
  assert.deepEqual(dependentsOf(r.tokens, 'a'), ['b', 'c', 'd']);
  const changed = processTokens({ ...doc, a: { $type: 'number', $value: 5 } });
  assert.deepEqual(['b', 'c', 'd'].map((id) => changed.tokens.get(id)!.value), [5, 5, 5]);
});

test('[FMT.x7-2-2-chained-references.1] chained aliases are followed to an explicit value', () => {
  assert.equal(valueOf({ a: { $type: 'number', $value: 3 }, b: { $value: '{a}' }, c: { $value: '{b}' }, d: { $value: '{c}' } }, 'd').value, 3);
});

test('[FMT.x7-2-3-circular-references.1][FMT.x7-2-3-circular-references.2][FMT.x6-7-4-circular-reference-detection.1] alias and $ref cycles are errors that name every token in the chain', () => {
  const r = processTokens({ a: { $type: 'number', $value: '{b}' }, b: { $type: 'number', $value: '{c}' }, c: { $type: 'number', $value: '{a}' } });
  const cycle = r.diagnostics.find((d) => d.code === 'REF_CYCLE')!;
  assert.deepEqual([...cycle.related!].sort(), ['a', 'b', 'c']);
  assert.equal(r.tokens.size, 0);
  assert.ok(errors({ a: { $type: 'number', $ref: '#/b/$value' }, b: { $type: 'number', $ref: '#/a/$value' } }).includes('REF_CYCLE'));
});

test('[FMT.x7-4-5-error-conditions.1][FMT.x7-5-3-error-conditions.1] reference errors: syntax, unresolvable, non-token, cycles, type mismatch, invalid property path', () => {
  const base = { n: { $type: 'number', $value: 1 }, c: { $type: 'color', $value: srgb(0, 0, 0) }, g: { x: { $type: 'number', $value: 1 } } };
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $value: '{n' } }), ['REF_SYNTAX']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $ref: 'n/$value' } }), ['REF_SYNTAX']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $ref: '#/n//$value' } }), ['REF_SYNTAX']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $value: '{missing}' } }), ['REF_UNRESOLVABLE']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $value: '{g}' } }), ['REF_NOT_TOKEN']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $value: '{c}' } }), ['REF_TYPE_MISMATCH']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $ref: '#/c/$value/nope' } }), ['REF_UNRESOLVABLE']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $ref: '#/c/$value/components/9' } }), ['REF_UNRESOLVABLE']);
  assert.deepEqual(errors({ ...base, t: { $type: 'number', $value: '{c.components.0}' } }), ['REF_UNRESOLVABLE']);
});

test('[FMT.x8-types.1][FMT.x8-types.2][FMT.x8-types.4] each value follows its type; errors say what and where', () => {
  const r = processTokens({ a: { $type: 'dimension', $value: { value: '4', unit: 'px' } } });
  const e = r.diagnostics.find((d) => d.code === 'INVALID_VALUE')!;
  assert.equal(e.path, '#/a');
  assert.match(e.message, /dimension\.value must be a number/);
});

test('[FMT.x6-8-migration-and-compatibility.2] deprecated pre-2025.10 patterns are reported as warnings', () => {
  assert.ok(warnings({ c: { $type: 'color', $value: '#ff0000' } }).includes('DEPRECATED_PATTERN'));
  assert.ok(warnings({ d: { $type: 'dimension', $value: '16px' } }).includes('DEPRECATED_PATTERN'));
});

test('[FMT.x8-2-dimension.1][FMT.x8-5-duration.1][FMT.x8-7-number.1] dimension, duration and number values', () => {
  assert.deepEqual(errors({ a: { $type: 'dimension', $value: { value: 1.5, unit: 'rem' } }, b: { $type: 'duration', $value: { value: 0.2, unit: 's' } }, c: { $type: 'number', $value: -0.5 } }), []);
  assert.deepEqual(errors({ a: { $type: 'dimension', $value: { value: 1, unit: 'em' } } }), ['INVALID_VALUE']);
  assert.deepEqual(errors({ a: { $type: 'duration', $value: { value: 1, unit: 'min' } } }), ['INVALID_VALUE']);
  assert.deepEqual(errors({ a: { $type: 'number', $value: '1' } }), ['INVALID_VALUE']);
});

test('[FMT.x8-3-font-family.1][FMT.x8-4-font-weight.1][FMT.x8-4-font-weight.2] fontFamily and fontWeight values', () => {
  assert.deepEqual(errors({ f: { $type: 'fontFamily', $value: ['Inter', 'Noto Sans', 'sans-serif'] }, w: { $type: 'fontWeight', $value: 'semi-bold' }, n: { $type: 'fontWeight', $value: 1000 } }), []);
  assert.deepEqual(errors({ f: { $type: 'fontFamily', $value: ['Inter', 3] } }), ['INVALID_VALUE']);
  for (const v of [0, 1001, 'Bold', 'semibold']) assert.deepEqual(errors({ w: { $type: 'fontWeight', $value: v } }), ['INVALID_VALUE'], String(v));
});

test('[FMT.x8-6-cubic-bezier.1] cubicBezier: four numbers, x in [0, 1], y unbounded', () => {
  assert.deepEqual(errors({ e: { $type: 'cubicBezier', $value: [0.5, -2, 0.5, 3] } }), []);
  assert.deepEqual(errors({ e: { $type: 'cubicBezier', $value: [1.1, 0, 0.5, 1] } }), ['INVALID_VALUE']);
  assert.deepEqual(errors({ e: { $type: 'cubicBezier', $value: [0, 0, 1] } }), ['INVALID_VALUE']);
});

test('[FMT.x9-3-stroke-style.1][FMT.x9-3-1-string-value.1][FMT.x9-3-2-object-value.1] strokeStyle string and object forms', () => {
  assert.deepEqual(errors({ a: { $type: 'strokeStyle', $value: 'dashed' }, b: { $type: 'strokeStyle', $value: { dashArray: [px(2), { value: 0.25, unit: 'rem' }], lineCap: 'round' } } }), []);
  assert.deepEqual(errors({ a: { $type: 'strokeStyle', $value: 'wavy' } }), ['INVALID_VALUE']);
  assert.deepEqual(errors({ a: { $type: 'strokeStyle', $value: { dashArray: [px(2)], lineCap: 'flat' } } }), ['INVALID_VALUE']);
  assert.deepEqual(errors({ d: { $type: 'dimension', $value: px(3) }, a: { $type: 'strokeStyle', $value: { dashArray: ['{d}', px(1)], lineCap: 'butt' } } }), []);
});

test('[FMT.x9-4-border.1][FMT.x9-4-border.2][FMT.x9-4-border.3][FMT.x9-4-border.4] border: color, width and style, explicit or by alias', () => {
  const doc = { c: { $type: 'color', $value: srgb(0, 0, 0) }, w: { $type: 'dimension', $value: px(1) }, s: { $type: 'strokeStyle', $value: 'solid' } };
  assert.deepEqual(errors({ ...doc, b: { $type: 'border', $value: { color: '{c}', width: '{w}', style: '{s}' } } }), []);
  assert.deepEqual(errors({ ...doc, b: { $type: 'border', $value: { color: '{w}', width: '{w}', style: '{s}' } } }), ['REF_TYPE_MISMATCH']);
  assert.deepEqual(errors({ ...doc, b: { $type: 'border', $value: { color: '{c}', width: '{w}' } } }), ['INVALID_VALUE']);
});

test('[FMT.x9-5-transition.1][FMT.x9-5-transition.2][FMT.x9-5-transition.3][FMT.x9-5-transition.4] transition: duration, delay, timingFunction', () => {
  const ok = { duration: { value: 200, unit: 'ms' }, delay: { value: 0, unit: 'ms' }, timingFunction: [0.4, 0, 0.2, 1] };
  assert.deepEqual(errors({ t: { $type: 'transition', $value: ok } }), []);
  assert.deepEqual(errors({ t: { $type: 'transition', $value: { ...ok, delay: px(0) } } }), ['INVALID_VALUE']);
  assert.deepEqual(errors({ t: { $type: 'transition', $value: { ...ok, timingFunction: 'ease' } } }), ['INVALID_VALUE']);
});

test('[FMT.x9-6-shadow.1][FMT.x9-6-shadow.2][FMT.x9-6-shadow.3][FMT.x9-6-shadow.4][FMT.x9-6-shadow.5][FMT.x9-6-shadow.6][FMT.x9-6-shadow.7] shadow: object, array, aliases to single shadows', () => {
  const s = { color: srgb(0, 0, 0, { alpha: 0.2 }), offsetX: px(0), offsetY: px(1), blur: px(2), spread: px(0) };
  const doc = { one: { $type: 'shadow', $value: s }, two: { $type: 'shadow', $value: [s, { ...s, inset: true }] } };
  assert.deepEqual(errors({ ...doc, layered: { $type: 'shadow', $value: ['{one}', s] } }), []);
  assert.deepEqual(errors({ ...doc, flat: { $type: 'shadow', $value: ['{two}'] } }), ['REF_TYPE_MISMATCH']);
  for (const k of ['color', 'offsetX', 'offsetY', 'blur', 'spread']) {
    const { [k]: _omit, ...rest } = s;
    assert.deepEqual(errors({ x: { $type: 'shadow', $value: rest } }), ['INVALID_VALUE'], k);
  }
});

test('[FMT.x9-7-gradient.1][FMT.x9-7-gradient.2][FMT.x9-7-gradient.3][FMT.x9-7-gradient.4] gradient stops; positions outside [0, 1] are clamped', () => {
  const v = valueOf({ g: { $type: 'gradient', $value: [{ color: srgb(1, 0, 0), position: -99 }, { color: srgb(0, 0, 1), position: 42 }] } }, 'g').value as { position: number }[];
  assert.deepEqual(v.map((s) => s.position), [0, 1]);
  assert.deepEqual(errors({ p: { $type: 'number', $value: 0.5 }, g: { $type: 'gradient', $value: [{ color: srgb(1, 0, 0), position: '{p}' }] } }), []);
  assert.deepEqual(errors({ g: { $type: 'gradient', $value: [{ color: srgb(1, 0, 0) }] } }), ['INVALID_VALUE']);
});

test('[FMT.x9-8-typography.1][FMT.x9-8-typography.2][FMT.x9-8-typography.3][FMT.x9-8-typography.4][FMT.x9-8-typography.5][FMT.x9-8-typography.6] typography: five required properties, aliases allowed', () => {
  const base = { ff: { $type: 'fontFamily', $value: 'Inter' }, lh: { $type: 'number', $value: 1.5 } };
  const t = { fontFamily: '{ff}', fontSize: px(16), fontWeight: 'regular', letterSpacing: px(0), lineHeight: '{lh}' };
  assert.deepEqual(errors({ ...base, t: { $type: 'typography', $value: t } }), []);
  assert.deepEqual(errors({ ...base, t: { $type: 'typography', $value: { ...t, lineHeight: px(24) } } }), ['INVALID_VALUE']);
  const { letterSpacing: _ls, ...missing } = t;
  assert.deepEqual(errors({ ...base, t: { $type: 'typography', $value: missing } }), ['INVALID_VALUE']);
});

// G02 graph, G03 resolution, G04 token accessibility, axis independence and DTCG translation-tool duties.
// Titles carry gate ids [Gnn] and DTCG statement ids [FMT…] consumed by the gate runners.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileTheme, cssDeclarations, cssName, codeName, findCollisions, matches, checkLayer, emitNative, emitNativeSupport, toPoints, isTextSize } from '@gi/theme-build';
import { brandDoc, codes, compiled, compileWith, freshCatalog, hexColor } from './helpers.ts';

const decl = async (id: string, ctx: string, name: string) => (await compiled(id)).declarations.get(ctx)!.get(name);
const LS = 'light/standard/comfortable/latn/standard';

test('[G02][G03][G04] the three catalog brands compile in every context permutation', async () => {
  for (const id of ['gi', 'fixture-teal', 'fixture-sun']) {
    const r = await compiled(id);
    assert.deepEqual(r.errors, [], id);
    assert.equal(r.resolved.size, 64, `${id}: 2 schemes × 2 contrasts × 2 densities × 4 scripts × 2 motions`);
    assert.equal(r.manifest!.status, id === 'gi' ? 'approved' : 'fixture');
  }
});

test('[G02] alias cycles, missing aliases and type mismatches in a brand revision are rejected', async () => {
  const cyc = brandDoc('fixture-teal');
  (cyc.ref as any).color.brand['600'] = { $value: '{ref.color.brand.700}' };
  (cyc.ref as any).color.brand['700'] = { $value: '{ref.color.brand.600}' };
  assert.deepEqual(codes(await compileWith(cyc)), ['ALIAS_CYCLE']);
  const missing = brandDoc('fixture-teal');
  (missing.ref as any).color.brand['600'] = { $value: '{ref.color.brand.650}' };
  assert.deepEqual(codes(await compileWith(missing)), ['ALIAS_MISSING']);
  const wrongType = brandDoc('fixture-teal');
  (wrongType.ref as any).color.brand['600'] = { $type: 'dimension', $value: { value: 1, unit: 'px' } };
  assert.ok(codes(await compileWith(wrongType)).length > 0);
});

test('[G02] dependency direction comp→sys→ref is enforced on the resolved graph', async () => {
  const cat = freshCatalog();
  (cat.files['tokens/comp/components.tokens.json'] as any).comp.button.height = { $type: 'dimension', $value: '{ref.size.11}' };
  const r = await compileWith(brandDoc('fixture-teal'), cat);
  assert.deepEqual(r.errors.map((e) => [e.code, e.messageKey, e.detail]), [['INVALID_SPEC', 'theme.convention.dependency', 'comp.button.height → ref.size.11']]);
});

test('[G02][FMT.x5-1-name-and-value.2][FMT.x6-10-3-translation-tools.1] names derive from full paths; collisions after transformation block the build', async () => {
  assert.equal(cssName(['sys', 'color', 'text', 'primary']), '--gi-sys-color-text-primary');
  assert.equal(codeName(['sys', 'color', 'data', 'categorical', '1']), 'sysColorDataCategorical1');
  // Same leaf name in different groups stays unique because the path is used.
  assert.notEqual(cssName(['comp', 'button', 'radius']), cssName(['comp', 'dialog', 'radius']));
  assert.deepEqual(findCollisions([{ id: 'a.Primary', name: '--gi-a-Primary' }, { id: 'a.primary', name: '--gi-a-primary' }], 'css').map((c) => c.ids), [['a.Primary', 'a.primary']]);
  const cat = freshCatalog();
  // comp.field.border emits --gi-comp-field-border-color; a token at comp.field.border-color would collide.
  (cat.files['tokens/comp/components.tokens.json'] as any).comp.field['border-color'] = { $type: 'color', $value: '{sys.color.border.default}' };
  const r = await compileWith(brandDoc('fixture-teal'), cat);
  assert.deepEqual(r.errors.map((e) => e.messageKey), ['theme.naming.collision']);
  assert.match(r.errors[0]!.detail!, /css: --gi-comp-field-border-color/);
});

test('[G02][G03] oracle: overrides reach the final value through aliases resolved after ordering', async () => {
  // fixture-sun's brand-role makes the primary foreground dark in light scheme; comp tokens follow the final graph.
  assert.equal(await decl('fixture-sun', LS, '--gi-sys-color-action-primary-foreground'), '#0e161e'); // neutral.950, derived from GI Graphite
  assert.equal(await decl('fixture-sun', LS, '--gi-sys-color-action-primary-background'), '#ffc61a');
  assert.equal(await decl('gi', LS, '--gi-sys-color-action-primary-foreground'), '#ffffff');
  // Brand shape preset flows into components.
  assert.equal(await decl('fixture-teal', LS, '--gi-comp-button-radius'), '10px');
  assert.equal(await decl('gi', LS, '--gi-comp-button-radius'), '4px');
  // contrast=high (order 7) wins over scheme (order 3).
  assert.equal(await decl('gi', 'light/high/comfortable/latn/standard', '--gi-sys-color-text-secondary'), '#18212b'); // GI Graphite
  assert.equal(await decl('gi', LS, '--gi-sys-color-text-secondary'), '#526071'); // GI Slate
});

test('[G03] brand revisions cannot write status, focus, neutral or sys roles, even if a later layer would fix it', async () => {
  const cat = freshCatalog();
  const { ownership, conventions } = cat.contracts;
  const brand = brandDoc('fixture-teal');
  (brand.ref as any).color.status = { danger: { 600: { $type: 'color', $value: hexColor('#00ff00') } } };
  (brand as any).sys = { color: { focus: { ring: { $type: 'color', $value: hexColor('#ffffff') } } } };
  const errors = checkLayer(brand, 'brand-ref', ownership, conventions);
  assert.deepEqual(errors.map((e) => [e.code, e.path]), [['OVERRIDE_FORBIDDEN', 'ref.color.status.danger.600'], ['OVERRIDE_FORBIDDEN', 'sys.color.focus.ring']]);
  assert.deepEqual(codes(await compileWith(brand)), ['OVERRIDE_FORBIDDEN']);
  const role = brandDoc('fixture-teal');
  (role.ref as any).color.role = { $type: 'color', light: { 'action-primary': { foreground: { $value: '{ref.color.status.danger.600}' } } } };
  assert.deepEqual(checkLayer(role, 'brand-ref', ownership, conventions).map((e) => e.messageKey), ['theme.override.role-target']);
  const incomplete = brandDoc('fixture-teal');
  delete (incomplete.ref as any).color.brand['600'];
  assert.deepEqual(checkLayer(incomplete, 'brand-ref', ownership, conventions).map((e) => [e.code, e.path]), [['ALIAS_MISSING', 'ref.color.brand.600']]);
  assert.ok(matches('ref.color.role.*.high.action-primary.*', ['ref', 'color', 'role', 'dark', 'high', 'action-primary', 'foreground']));
  assert.ok(!matches('ref.color.brand.*', ['ref', 'color', 'brand', '600', 'x']));
});

test('[G03] every catalog layer document writes only what its layer owns', () => {
  const cat = freshCatalog();
  for (const [path, doc] of Object.entries(cat.files)) {
    if (path.endsWith('.resolver.json')) continue;
    const layer = (doc.$extensions as any)['org.gi.design'].layer as string;
    assert.deepEqual(checkLayer(doc, layer, cat.contracts.ownership, cat.contracts.conventions, path), [], path);
  }
});

test('[G03] undeclared context values are rejected; defaults are explicit in the manifest', async () => {
  const { loadThemeResolver } = await import('@gi/theme-build');
  const { resolve } = await import('@gi/dtcg');
  const cat = freshCatalog();
  const loaded = await loadThemeResolver(cat, brandDoc('gi'));
  assert.throws(() => resolve(loaded, { scheme: 'sepia' }), (e: any) => e.diagnostics.some((d: any) => d.code === 'INPUT_UNKNOWN_CONTEXT'));
  assert.throws(() => resolve(loaded, { tenant: 'other' }), (e: any) => e.diagnostics.some((d: any) => d.code === 'INPUT_UNKNOWN_MODIFIER'));
  const m = (await compiled('gi')).manifest!;
  assert.deepEqual(m.defaults, { scheme: 'light', contrast: 'standard', density: 'comfortable' });
  assert.deepEqual(m.contexts, { scheme: ['light', 'dark'], contrast: ['standard', 'high'], density: ['comfortable', 'compact'], script: ['latn', 'arab', 'hebr', 'jpan'], motion: ['standard', 'reduced'] });
});

test('[G04] every declared pair passes its threshold in all four color contexts, for every catalog brand', async () => {
  const pairs = freshCatalog().contracts.contrastPairs.pairs.length;
  for (const id of ['gi', 'fixture-teal', 'fixture-sun']) {
    const r = await compiled(id);
    assert.equal(r.contrast.length, pairs * 4, id);
    assert.deepEqual(r.contrast.filter((c) => !c.pass), [], id);
    for (const c of r.contrast) assert.ok(c.ratio >= c.threshold);
  }
});

test('[G04] a failing pair blocks publication; ratios are compared unrounded', async () => {
  // #777777 on white is 4.478:1 — it would round to 4.5 but must fail.
  const brand = brandDoc('fixture-teal');
  (brand.ref as any).color.brand['600'] = { $value: hexColor('#777777') };
  const r = await compileWith(brand);
  assert.equal(r.ok, false);
  const fail = r.errors.find((e) => e.path === 'sys.color.action.primary.foreground / sys.color.action.primary.background')!;
  assert.equal(fail.code, 'CONTRAST_FAILED');
  assert.match(fail.detail!, /^light\/standard 4\.47\d < 4\.5$/);
  assert.equal(r.manifest, undefined);
  assert.equal(r.files.size, 0);
  // The adverse yellow brand fails with white text unless its published brand-role sets a dark foreground.
  const sun = brandDoc('fixture-sun');
  delete (sun.ref as any).color.role;
  assert.ok((await compileWith(sun)).errors.some((e) => e.code === 'CONTRAST_FAILED' && e.detail!.startsWith('light/standard')));
});

test('[G04] contrast uses the emitted sRGB bytes after alpha compositing', async () => {
  const r = await compiled('gi');
  const scrim = r.declarations.get(LS)!.get('--gi-sys-color-overlay-scrim');
  assert.equal(scrim, 'rgb(0 0 0 / 0.56)');
});

test('[G02] axis independence: the generated CSS cascade equals the resolver output for all 64 permutations', async () => {
  // compileTheme simulates base + layer deltas + color rule and compares with each resolved permutation; a crossing fails.
  const cat = freshCatalog();
  (cat.files['tokens/density/compact.tokens.json'] as any).sys.color = { $type: 'color', text: { primary: { $value: '{ref.color.neutral.1000}' } } };
  (cat.contracts.ownership.layers as any).density.may.push('sys.color.**');
  const r = await compileWith(brandDoc('fixture-teal'), cat);
  assert.deepEqual(r.errors.map((e) => [e.code, e.messageKey]), [['UNSUPPORTED_CAPABILITY', 'theme.axes.crossing']]);
  // Positive: density, script and motion deltas are disjoint from color tokens.
  const ok = await compiled('gi');
  assert.equal(ok.declarations.get('light/standard/compact/latn/standard')!.get('--gi-sys-size-control-height'), '2.25rem');
  assert.equal(ok.declarations.get('light/standard/comfortable/arab/standard')!.get('--gi-sys-typography-family-ui'), '"Noto Sans Arabic", sans-serif');
  assert.equal(ok.declarations.get('light/standard/comfortable/latn/reduced')!.get('--gi-sys-motion-duration-short'), '0ms');
});

test('[G09] compilation is deterministic and independent of catalog key order', async () => {
  const a = await compiled('gi');
  const cat = freshCatalog();
  cat.files = Object.fromEntries(Object.entries(cat.files).reverse());
  const b = await compileTheme({ catalog: cat, tenantId: 'gi', revision: 1, brand: brandDoc('gi'), status: 'approved' });
  assert.deepEqual([...b.files], [...a.files]);
  assert.equal(b.manifest!.contentHash, a.manifest!.contentHash);
  const c = await compileTheme({ catalog: cat, tenantId: 'gi', revision: 2, brand: brandDoc('gi'), status: 'approved' });
  assert.notEqual(c.manifest!.contentHash, a.manifest!.contentHash, 'the revision is part of the content identity');
});

test('[FMT.x9-2-groups-versus-composite-tokens.2][FMT.x9-8-typography.6] composite tokens get specialized outputs; lineHeight is a fontSize multiplier', () => {
  const border = cssDeclarations('border', { color: hexColor('#6c727b'), width: { value: 1, unit: 'px' }, style: 'solid' });
  assert.deepEqual(border, { '': '1px solid #6c727b', '-width': '1px', '-style': 'solid', '-color': '#6c727b' });
  const typo = cssDeclarations('typography', { fontFamily: ['Inter'], fontSize: { value: 1, unit: 'rem' }, fontWeight: 'semi-bold', letterSpacing: { value: 0, unit: 'px' }, lineHeight: 1.5 });
  assert.equal(typo[''], '600 1rem/1.5 "Inter", sans-serif');
  const tr = cssDeclarations('transition', { duration: { value: 150, unit: 'ms' }, delay: { value: 0, unit: 'ms' }, timingFunction: [0.2, 0, 0, 1] });
  assert.equal(tr['-timing-function'], 'cubic-bezier(0.2, 0, 0, 1)');
  assert.equal(cssDeclarations('shadow', [{ color: hexColor('#000000'), offsetX: { value: 0, unit: 'px' }, offsetY: { value: 1, unit: 'px' }, blur: { value: 2, unit: 'px' }, spread: { value: 0, unit: 'px' }, inset: true }])[''], 'inset 0px 1px 2px 0px #000000');
  assert.equal(cssDeclarations('gradient', [{ color: hexColor('#ffffff'), position: 0 }, { color: hexColor('#000000'), position: 1 }])[''], '#ffffff 0%, #000000 100%');
});

test('[FMT.x9-3-3-fallbacks.1] strokeStyle objects fall back to the closest CSS keyword', () => {
  assert.equal(cssDeclarations('strokeStyle', { dashArray: [{ value: 4, unit: 'px' }, { value: 2, unit: 'px' }], lineCap: 'round' })[''], 'dashed');
  assert.equal(cssDeclarations('border', { color: hexColor('#000000'), width: { value: 1, unit: 'px' }, style: { dashArray: [{ value: 1, unit: 'px' }], lineCap: 'butt' } })['-style'], 'dashed');
  assert.equal(cssDeclarations('strokeStyle', 'dotted')[''], 'dotted');
});

test('[FMT.x8-2-1-validation.1][FMT.x8-2-1-validation.2] px→dp/pt one to one; rem→16dp/16sp (declared lossy conversion)', async () => {
  assert.equal(toPoints({ value: 2, unit: 'px' }), 2);
  assert.equal(toPoints({ value: 1.25, unit: 'rem' }), 20);
  assert.ok(isTextSize(['ref', 'font-size', '100']));
  const r = await compiled('gi');
  const kt = emitNative(r, 'kotlin', { packageName: 'org.gi.design.tokens', typeName: 'GiTheme' });
  assert.match(kt, /val sysSizeControlHeight: Float = 44\.0f/);
  assert.match(kt, /val sysShapeRadiusControl: Float = 4\.0f/);
  // Typography: 0.875rem → 14sp; lineHeight 1.35 × 14 = 18.9 (multiplier, §9.8).
  assert.match(kt, /val sysTypographyLabelMd: GiTextStyle = GiTextStyle\(fontFamily = listOf\("Inter Variable", "Inter"\), fontSize = 14\.0f, fontWeight = 500, lineHeight = 18\.9f, letterSpacing = 0\.0f\)/);
  const swift = emitNative(r, 'swift', { typeName: 'GiTheme' });
  assert.match(swift, /public static let sysSizeControlHeight: Double = 44\.0/);
  assert.match(swift, /public static let darkHigh = GiThemeColors\(/);
});

test('[FMT.x5-2-1-description.5] descriptions are rendered as doc comments next to the exported constants', async () => {
  const kt = emitNative(await compiled('gi'), 'kotlin', { packageName: 'org.gi.design.tokens', typeName: 'GiTheme' });
  assert.match(kt, /\/\*\* Objetivo táctil GI 44 × 44 CSS px \(política propia; WCAG 2\.2 AA exige 24 × 24\)\. — dp \*\/\n\s+val sysSizeTargetMinimum: Float = 44\.0f/);
});

test('[G08] support types are emitted once (GiTypes), so several brands link in one module', async () => {
  const kt = emitNative(await compiled('gi'), 'kotlin', { packageName: 'org.gi.design.tokens', typeName: 'GiTheme' });
  const swift = emitNative(await compiled('gi'), 'swift', { typeName: 'GiTheme' });
  assert.doesNotMatch(kt, /data class GiTextStyle/);
  assert.doesNotMatch(swift, /struct GiColor/);
  assert.match(emitNativeSupport('kotlin', { packageName: 'org.gi.design.tokens' }), /^package org\.gi\.design\.tokens$[\s\S]*data class GiTextStyle/m);
  assert.match(emitNativeSupport('swift'), /public struct GiColor/);
});

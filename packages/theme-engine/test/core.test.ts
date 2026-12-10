// Portable core of the Theme Engine: manifest validation (parity with the JSON Schema), compatibility,
// preference policies, storage and SSR rendering. Gate tags: [G05] runtime, [G07] isolation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { ThemeError, assertManifest, effectiveContext, loadAsset, manifestProblem, readPreferences, scriptForLocale, watchSystem, writePreferences, type ThemeManifestV1 } from '@gi/theme-engine';
import { attributeString, renderThemeHead, snapshotJson } from '@gi/theme-engine/server';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const index = read('packages/tokens/dist/themes/index.json');
const manifest = (t: string): ThemeManifestV1 => read(`packages/tokens/dist/${index[t].manifest}`);
const ajv = new Ajv2020({ allErrors: true, strictRequired: false });
const schemaValid = ajv.compile(read('contracts/schemas/theme-manifest.schema.json'));

const MUTATIONS: [string, (m: any) => void][] = [
  ['extra property', (m) => { m.css = 'x'; }],
  ['schemaVersion', (m) => { m.schemaVersion = 2; }],
  ['tenant traversal', (m) => { m.tenantId = '../a'; }],
  ['tenant uppercase', (m) => { m.tenantId = 'GI'; }],
  ['revision 0', (m) => { m.brandRevision = 0; }],
  ['revision float', (m) => { m.brandRevision = 1.5; }],
  ['token range', (m) => { m.tokenVersion = '^0.1.0'; }],
  ['engine range', (m) => { m.engineRange = '*'; }],
  ['content hash', (m) => { m.contentHash = 'abc'; }],
  ['context empty', (m) => { m.contexts.scheme = []; }],
  ['context duplicate', (m) => { m.contexts.scheme = ['light', 'light']; }],
  ['context extra axis', (m) => { m.contexts.tenant = ['a']; }],
  ['defaults system', (m) => { m.defaults.scheme = 'system'; }],
  ['artifact key', (m) => { m.artifacts['../x'] = m.artifacts.base; }],
  ['artifact path traversal', (m) => { m.artifacts.base.path = '../base.css'; }],
  ['artifact absolute url', (m) => { m.artifacts.base.path = 'https://evil.invalid/x.css'; }],
  ['artifact media type', (m) => { m.artifacts.base.mediaType = 'text/html'; }],
  ['artifact sha', (m) => { m.artifacts.base.sha256 = 'XYZ'; }],
  ['artifact integrity', (m) => { m.artifacts.base.integrity = 'sha256-abc'; }],
  ['artifact bytes', (m) => { m.artifacts.base.bytes = 0; }],
  ['artifact extra', (m) => { m.artifacts.base.url = 'x'; }],
];

test('[G05] manifest validation agrees with the JSON Schema on valid manifests and every mutation', () => {
  for (const t of Object.keys(index)) {
    const m = manifest(t);
    assert.equal(schemaValid(m), true, t);
    assert.equal(manifestProblem(m), undefined, t);
    for (const [name, mutate] of MUTATIONS) {
      const x = structuredClone(m);
      mutate(x);
      assert.equal(schemaValid(x), false, `${name}: schema`);
      assert.notEqual(manifestProblem(x), undefined, `${name}: engine`);
    }
  }
});

// Logos: a valid entry per scheme, then mutations each layer must refuse alike.
const LOGO = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><title>Logo ficticio</title></svg>');
const sha256 = createHash('sha256').update(LOGO).digest('hex');
const withLogo = (m: ThemeManifestV1): any => ({ ...structuredClone(m), assets: { 'logo/light': { path: `logo-light.${sha256.slice(0, 12)}.svg`, mediaType: 'image/svg+xml', sha256, integrity: `sha384-${createHash('sha384').update(LOGO).digest('base64')}`, bytes: LOGO.length, alt: 'Logo de Fixture (ficticio)' } } });
const ASSET_MUTATIONS: [string, (m: any) => void][] = [
  ['asset key', (m) => { m.assets['logo/print'] = m.assets['logo/light']; }],
  ['asset path scheme mismatch', (m) => { m.assets['logo/light'].path = m.assets['logo/light'].path.replace('light', 'dark'); }],
  ['asset path traversal', (m) => { m.assets['logo/light'].path = '../logo-light.abcdefabcdef.svg'; }],
  ['asset path url', (m) => { m.assets['logo/light'].path = 'https://evil.invalid/logo.svg'; }],
  ['asset media type', (m) => { m.assets['logo/light'].mediaType = 'text/html'; }],
  ['asset sha', (m) => { m.assets['logo/light'].sha256 = 'XYZ'; }],
  ['asset integrity', (m) => { m.assets['logo/light'].integrity = 'sha256-abc'; }],
  ['asset too big', (m) => { m.assets['logo/light'].bytes = 262145; }],
  ['asset alt empty', (m) => { m.assets['logo/light'].alt = ''; }],
  ['asset extra', (m) => { m.assets['logo/light'].href = 'x'; }],
];

test('[G05][G07] manifest assets: schema and engine agree on valid logos and on every mutation', () => {
  for (const t of Object.keys(index)) {
    const m = withLogo(manifest(t));
    assert.equal(schemaValid(m), true, `${t}: ${JSON.stringify(schemaValid.errors)}`);
    assert.equal(manifestProblem(m), undefined, t);
    for (const [name, mutate] of ASSET_MUTATIONS) {
      const x = structuredClone(m);
      mutate(x);
      assert.equal(schemaValid(x), false, `${name}: schema`);
      assert.notEqual(manifestProblem(x), undefined, `${name}: engine`);
    }
  }
});

test('[G07] loadAsset re-hashes the logo: tampered, substituted or unreachable bytes never reach the page', async () => {
  const m = withLogo(manifest('gi'));
  const real = globalThis.fetch;
  const serve = (body: Uint8Array | null) => { globalThis.fetch = (async () => (body ? new Response(body as BodyInit) : new Response('', { status: 404 }))) as typeof fetch; };
  try {
    serve(LOGO);
    const ok = await loadAsset(m, 'logo/light', '/t/');
    assert.ok(ok?.url.startsWith('blob:'));
    assert.equal(ok?.alt, 'Logo de Fixture (ficticio)');
    const blob = await (await real(ok!.url).catch(() => undefined))?.blob().catch(() => undefined);
    if (blob) assert.equal(blob.type, 'image/svg+xml'); // type from the manifest, not from the response
    URL.revokeObjectURL(ok!.url);
    assert.equal(await loadAsset(m, 'logo/dark', '/t/'), undefined);
    const tampered = new Uint8Array(LOGO); tampered[10] ^= 1;
    serve(tampered);
    await assert.rejects(loadAsset(m, 'logo/light', '/t/'), (e: unknown) => e instanceof ThemeError && e.code === 'INTEGRITY_MISMATCH');
    serve(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
    await assert.rejects(loadAsset(m, 'logo/light', '/t/'), (e: unknown) => e instanceof ThemeError && e.code === 'INTEGRITY_MISMATCH');
    serve(null);
    await assert.rejects(loadAsset(m, 'logo/light', '/t/'), (e: unknown) => e instanceof ThemeError && e.code === 'ARTIFACT_UNAVAILABLE');
  } finally {
    globalThis.fetch = real;
  }
});

test('[G05] compatibility: contract major and engine range are enforced', () => {
  const m = manifest('gi');
  assert.doesNotThrow(() => assertManifest(m));
  const code = (patch: Partial<ThemeManifestV1>) => { try { assertManifest({ ...structuredClone(m), ...patch }); return 'ok'; } catch (e) { return (e as ThemeError).code; } };
  assert.equal(code({ tokenContractMajor: 2 }), 'VERSION_INCOMPATIBLE');
  assert.equal(code({ engineRange: '>=0.2.0 <0.3.0' }), 'VERSION_INCOMPATIBLE');
  assert.equal(code({ engineRange: '>=0.0.1 <0.1.0' }), 'VERSION_INCOMPATIBLE');
  const noColor = structuredClone(m); delete (noColor.artifacts as any)['color/light/standard'];
  assert.equal(code(noColor), 'INVALID_SPEC');
});

test('[G05] preference precedence: user, OS, tenant default, GI fallback', () => {
  const m = manifest('fixture-teal');
  const dark = { ...structuredClone(m), defaults: { scheme: 'dark' as const, contrast: 'standard' as const, density: 'compact' as const } };
  const os = (dark_: boolean | null, more: boolean | null = null, reduce: boolean | null = null) => ({ dark: dark_, moreContrast: more, reducedMotion: reduce });
  const ctx = (mm: ThemeManifestV1, u: any, s: any) => { const c = effectiveContext(mm, u, s); return [c.scheme, c.contrast, c.motion, c.density].join('/'); };
  assert.equal(ctx(m, undefined, os(null)), 'light/standard/standard/comfortable', 'no preference: tenant default');
  assert.equal(ctx(dark, undefined, os(false)), 'dark/standard/standard/compact', 'tenant default without a user choice');
  assert.equal(ctx(dark, { v: 1, scheme: 'system' }, os(false)), 'light/standard/standard/compact', 'system follows the OS');
  assert.equal(ctx(dark, { v: 1, scheme: 'system' }, os(null)), 'dark/standard/standard/compact', 'unknown OS: tenant default');
  assert.equal(ctx(m, { v: 1, scheme: 'dark', density: 'compact' }, os(false)), 'dark/standard/standard/compact', 'explicit user choice');
  assert.equal(ctx(m, undefined, os(null, true)), 'light/high/standard/comfortable', 'OS more contrast activates high');
  assert.equal(ctx(m, { v: 1, contrast: 'standard' }, os(null, true)), 'light/standard/standard/comfortable', 'explicit standard is respected');
  assert.equal(ctx(m, { v: 1, motion: 'standard' }, os(null, null, true)), 'light/standard/reduced/comfortable', 'OS reduced motion always wins');
  assert.equal(effectiveContext(m, undefined, os(null), 'arab').script, 'arab');
  assert.equal(effectiveContext(m, undefined, os(null), 'cyrl').script, 'latn', 'undeclared scripts fall back to latn');
});

test('[G05] script from locale is limited to declared scripts', () => {
  const declared = ['latn', 'arab', 'hebr', 'jpan'];
  assert.deepEqual(['es-AR', 'en', 'ar', 'he', 'ja', 'ru', 'zz-invalid-'].map((l) => scriptForLocale(l, declared)), ['latn', 'latn', 'arab', 'hebr', 'jpan', 'latn', 'latn']);
});

test('[G05][G07] preferences are versioned per tenant and user; invalid data and storage failures are tolerated', () => {
  const store = new Map<string, string>();
  const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(writePreferences(s, 'fixture-teal', 'u1', { v: 1, scheme: 'dark' }), true);
  assert.deepEqual(readPreferences(s, 'fixture-teal', 'u1'), { v: 1, scheme: 'dark' });
  assert.equal(readPreferences(s, 'fixture-sun', 'u1'), undefined, 'another tenant does not see it');
  assert.equal(readPreferences(s, 'fixture-teal', 'u2'), undefined, 'another user does not see it');
  store.set('gi-theme-pref:v1:fixture-teal:u3', '{"v":2,"scheme":"dark"}');
  store.set('gi-theme-pref:v1:fixture-teal:u4', '{"v":1,"scheme":"sepia"}');
  store.set('gi-theme-pref:v1:fixture-teal:u5', '{not json');
  for (const u of ['u3', 'u4', 'u5']) assert.equal(readPreferences(s, 'fixture-teal', u), undefined, u);
  assert.equal(writePreferences(s, 'fixture-teal', 'u1', { v: 1, css: 'x' } as any), false, 'only the schema is stored');
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(readPreferences(throwing, 'a', 'b'), undefined);
  assert.equal(writePreferences(throwing, 'a', 'b', { v: 1 }), false);
});

test('[G05] OS listeners are registered only for the signals in use and released on dispose', () => {
  const live = new Map<string, number>();
  const win = { matchMedia: (q: string) => ({ matches: false, addEventListener: () => live.set(q, (live.get(q) ?? 0) + 1), removeEventListener: () => live.set(q, live.get(q)! - 1) }) } as any;
  const stopA = watchSystem(win, { v: 1, scheme: 'dark', contrast: 'high' }, () => {});
  assert.deepEqual([...live.keys()], ['(prefers-reduced-motion: reduce)']);
  const stopB = watchSystem(win, { v: 1, scheme: 'system' }, () => {});
  assert.deepEqual([...live.keys()].sort(), ['(prefers-color-scheme: dark)', '(prefers-contrast: more)', '(prefers-reduced-motion: reduce)']);
  stopA(); stopB();
  assert.ok([...live.values()].every((n) => n === 0));
});

test('[G07] SSR helpers are pure: deterministic output, escaped values, no cross-request state', async () => {
  const a = manifest('fixture-teal'), b = manifest('fixture-sun');
  const ca = effectiveContext(a, undefined, { dark: null, moreContrast: null, reducedMotion: null });
  const cb = effectiveContext(b, { v: 1, scheme: 'dark' }, { dark: null, moreContrast: null, reducedMotion: null });
  const render = (m: ThemeManifestV1, c: any) => `${renderThemeHead(m, c, `/themes/${m.tenantId}/r1/`)}|${attributeString(c)}|${snapshotJson(m, c)}`;
  const once = [render(a, ca), render(b, cb)];
  const interleaved = await Promise.all(Array.from({ length: 200 }, (_, i) => new Promise<string>((res) => setTimeout(() => res(i % 2 ? render(b, cb) : render(a, ca)), Math.random() * 5))));
  interleaved.forEach((html, i) => assert.equal(html, once[i % 2]));
  assert.ok(once[0]!.includes('fixture-teal') && !once[0]!.includes('fixture-sun'));
  assert.match(once[1]!, /data-gi-scheme="dark"/);
  assert.match(once[0]!, /integrity="sha384-/);
  const evil = { ...ca, script: '"><script>' } as any;
  assert.throws(() => renderThemeHead(a, evil, '/'), (e: ThemeError) => e.code === 'UNKNOWN_CONTEXT');
  assert.ok(!snapshotJson(a, { ...ca, tenantId: '</script>' } as any).includes('</script>'));
});

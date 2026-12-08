// Structural validation (Ajv) of contracts, sources and built artifacts; integrity; reproducible build (G01, G09).
// Ajv checks structure only; semantics, references and color are covered by @gi/dtcg and @gi/theme-build tests.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
// strictRequired is off: oneOf branches legitimately require properties declared by the parent schema.
const ajv2020 = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
// The official schemas are draft-07 and embed sub-schemas with their own $id: one Ajv instance per schema.
const draft07 = () => new Ajv({ allErrors: true, strict: false, validateFormats: false });
const schema = (name: string) => ajv2020.compile(read(`contracts/schemas/${name}.schema.json`));
const walk = (d: string): string[] => readdirSync(d).flatMap((e) => (statSync(join(d, e)).isDirectory() ? walk(join(d, e)) : [join(d, e)]));
const dist = join(root, 'packages/tokens/dist');

test('[G01] GI contracts are valid against their JSON Schemas (2020-12)', () => {
  for (const name of ['ownership', 'gi-conventions', 'contrast-pairs', 'capabilities']) {
    const v = schema(name);
    assert.ok(v(read(`contracts/${name}.json`)), `${name}: ${ajv2020.errorsText(v.errors)}`);
  }
});

test('[G01] catalog token and resolver documents pass the official DTCG 2025.10 JSON Schemas', () => {
  const fa = draft07(), ra = draft07();
  const format = fa.compile(read('vendor/dtcg-2025.10/format.schema.json'));
  const resolver = ra.compile(read('vendor/dtcg-2025.10/resolver.schema.json'));
  const files = [...walk(join(root, 'tokens')), ...walk(join(root, 'themes'))];
  assert.ok(files.length >= 17);
  for (const f of files) assert.ok(format(JSON.parse(readFileSync(f, 'utf8'))), `${f}: ${fa.errorsText(format.errors)}`);
  assert.ok(resolver(read('resolvers/gi.resolver.json')), ra.errorsText(resolver.errors));
});

test('[G01] ThemeSpecV1 schema: closed properties, exactly one of seedSrgb/palette, bounded values', () => {
  const v = schema('theme-spec');
  const ok = { schemaVersion: 1, tenantId: 'fixture-teal', revision: 3, baseTokenVersion: '0.1.0', brand: { seedSrgb: '#0d7a72', radiusPreset: 'rounded', fontPreset: 'gi' }, defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' } };
  assert.ok(v(ok), ajv2020.errorsText(v.errors));
  const bad = (patch: (s: any) => void) => { const s = structuredClone(ok) as any; patch(s); return v(s); };
  assert.equal(bad((s) => { s.brand.palette = {}; }), false, 'seed and palette together');
  assert.equal(bad((s) => { delete s.brand.seedSrgb; }), false, 'neither seed nor palette');
  assert.equal(bad((s) => { s.brand.css = 'body{}'; }), false, 'free CSS is not part of the contract');
  assert.equal(bad((s) => { s.revision = 0; }), false);
  assert.equal(bad((s) => { s.baseTokenVersion = '^0.1.0'; }), false, 'floating ranges are refused');
  assert.equal(bad((s) => { s.tenantId = '../other'; }), false);
  assert.equal(bad((s) => { s.brand.seedSrgb = 'red'; }), false);
  assert.equal(bad((s) => { s.defaults.scheme = 'system'; }), false, 'a tenant default is a concrete scheme');
});

test('[G09][G12] built manifests validate; every artifact matches its sha256, SRI integrity and size', () => {
  const v = schema('theme-manifest');
  const index = JSON.parse(readFileSync(join(dist, 'themes/index.json'), 'utf8'));
  assert.deepEqual(Object.keys(index), ['fixture-sun', 'fixture-teal', 'gi']);
  assert.equal(index.gi.status, 'provisional');
  for (const { manifest } of Object.values(index) as { manifest: string }[]) {
    const m = JSON.parse(readFileSync(join(dist, manifest), 'utf8'));
    assert.ok(v(m), ajv2020.errorsText(v.errors));
    assert.equal(Object.keys(m.artifacts).length, 9);
    for (const a of Object.values(m.artifacts) as any[]) {
      const bytes = readFileSync(join(dist, dirname(manifest), a.path));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), a.sha256);
      assert.equal(`sha384-${createHash('sha384').update(bytes).digest('base64')}`, a.integrity);
      assert.equal(bytes.length, a.bytes);
      assert.ok(a.path.includes(a.sha256.slice(0, 12)), 'content-addressed names');
    }
  }
  const sums = readFileSync(join(dist, 'SHA256SUMS'), 'utf8').trim().split('\n');
  for (const line of sums) {
    const [hash, rel] = line.split('  ');
    assert.equal(createHash('sha256').update(readFileSync(join(dist, rel!))).digest('hex'), hash, rel);
  }
});

test('[G09] two clean builds produce identical bytes', () => {
  const builds = [0, 1].map(() => {
    const out = mkdtempSync(join(tmpdir(), 'gi-tokens-'));
    execFileSync(process.execPath, [join(root, 'packages/tokens/scripts/build.mjs'), '--out', out], { cwd: root, stdio: 'pipe' });
    const sums = readFileSync(join(out, 'SHA256SUMS'), 'utf8');
    rmSync(out, { recursive: true, force: true });
    return sums;
  });
  assert.equal(builds[0], builds[1]);
  assert.equal(builds[0], readFileSync(join(dist, 'SHA256SUMS'), 'utf8'), 'the checked dist matches a clean build');
});

test('[G06] generated CSS carries no tenant data outside its scope selector', () => {
  for (const tenant of ['gi', 'fixture-teal', 'fixture-sun']) {
    const dir = join(dist, 'themes', tenant, 'r1');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
      const css = readFileSync(join(dir, f), 'utf8');
      const selectors = css.split('\n').filter((l) => l.trim().endsWith('{') && !l.trim().startsWith('@media')).map((l) => l.trim());
      assert.ok(selectors.length > 0);
      for (const s of selectors) assert.ok(s.startsWith(`[data-gi-theme="${tenant}"]`), `${tenant}/${f}: ${s}`);
      assert.doesNotMatch(css, /url\(|@import|expression\(/, 'no remote resources in token CSS');
    }
  }
});

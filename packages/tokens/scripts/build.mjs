#!/usr/bin/env node
// Builds @gi/tokens from the catalog: one immutable theme revision per catalog brand, typed CSS variable names,
// native sources, contrast reports and checksums. Output is deterministic (G09): no timestamps, sorted keys.
// Usage: node scripts/build.mjs [--out <dir>]
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stableStringify } from '@gi/dtcg';
import { compileTheme, cssDeclarations, cssName, emitNative, emitNativeSupport, loadCatalogFromRepo } from '@gi/theme-build';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..');
const root = join(pkgDir, '..', '..');
const outArg = process.argv.indexOf('--out');
const out = outArg > 0 ? process.argv[outArg + 1] : join(pkgDir, 'dist');
rmSync(out, { recursive: true, force: true });
const write = (rel, content) => { const p = join(out, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, content); };

const catalog = loadCatalogFromRepo(root);
const index = {};
let names;
const failures = [];
for (const [tenantId, brand] of Object.entries(catalog.brands).sort(([a], [b]) => (a < b ? -1 : 1))) {
  const r = await compileTheme({ catalog, tenantId, revision: 1, brand: catalog.files[brand.path], status: brand.status });
  if (!r.ok) { failures.push(...r.errors.map((e) => `${tenantId}: ${e.code} ${e.path ?? ''} ${e.detail ?? ''}`)); continue; }
  const dir = `themes/${tenantId}/r1`;
  for (const [p, c] of r.files) write(`${dir}/${p}`, c);
  write(`${dir}/manifest.json`, stableStringify(r.manifest));
  write(`reports/contrast.${tenantId}.json`, stableStringify({ tenantId, status: brand.status, pairs: r.contrast }));
  const type = tenantId === 'gi' ? 'GiTheme' : `Gi${tenantId.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('')}Theme`;
  write(`native/android/${type}.kt`, emitNative(r, 'kotlin', { packageName: 'org.gi.design.tokens', typeName: type }));
  write(`native/ios/${type}.swift`, emitNative(r, 'swift', { typeName: type }));
  index[tenantId] = { status: brand.status, revision: 1, manifest: `${dir}/manifest.json`, contentHash: r.manifest.contentHash };
  names ??= r.tokens.get('light/standard');
}
if (failures.length) { console.error(`build FAILED\n  ${failures.join('\n  ')}`); process.exit(1); }
write('themes/index.json', stableStringify(index));
write('native/android/GiTypes.kt', emitNativeSupport('kotlin', { packageName: 'org.gi.design.tokens' }));
write('native/ios/GiTypes.swift', emitNativeSupport('swift'));

// Typed CSS variable names (the public contract). Descriptions are rendered as doc comments (DTCG §5.2.1).
const entries = [];
for (const t of names.values()) for (const suffix of Object.keys(cssDeclarations(t.type, t.value))) entries.push({ id: t.id + (suffix ? `#${suffix.slice(1)}` : ''), css: cssName(t.path) + suffix, type: t.type, description: t.description });
entries.sort((a, b) => (a.id < b.id ? -1 : 1));
const comment = (e) => `  /** ${[e.description, `$type ${e.type}`].filter(Boolean).join(' — ').replace(/\*\//g, '* /')} */\n`;
write('tokens.js', `// Generado; no editar.\nexport const cssVar = Object.freeze({\n${entries.map((e) => `  ${JSON.stringify(e.id)}: ${JSON.stringify(`var(${e.css})`)},`).join('\n')}\n});\nexport const cssProperty = Object.freeze({\n${entries.map((e) => `  ${JSON.stringify(e.id)}: ${JSON.stringify(e.css)},`).join('\n')}\n});\n`);
write('tokens.d.ts', `// Generado; no editar.\nexport declare const cssVar: {\n${entries.map((e) => `${comment(e)}  readonly ${JSON.stringify(e.id)}: ${JSON.stringify(`var(${e.css})`)};`).join('\n')}\n};\nexport declare const cssProperty: { readonly [K in keyof typeof cssVar]: string };\nexport type TokenName = keyof typeof cssVar;\n`);
write('NOTICE', `@gi/tokens ${catalog.tokenVersion}\nDatos de tokens GI generados desde el catálogo del repositorio gi-design-system.\nLa paleta de la marca "gi" es la identidad GI aprobada (DESIGN-02); los pasos no primitivos son derivados.\nLas marcas fixture-* son ficticias.\nNo incluye fuentes ni iconos: Inter, Geist y Noto (OFL-1.1) y Lucide (ISC) se distribuyen por sus propios paquetes.\n`);

const files = [];
const walk = (d) => { for (const e of readdirSync(d)) { const p = join(d, e); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
walk(out);
const sums = files.map((p) => relative(out, p).split(sep).join('/')).sort().map((rel) => `${createHash('sha256').update(readFileSync(join(out, rel))).digest('hex')}  ${rel}`);
write('SHA256SUMS', `${sums.join('\n')}\n`);
console.log(`@gi/tokens: ${Object.keys(index).length} themes, ${files.length} files → ${relative(process.cwd(), out) || '.'}`);

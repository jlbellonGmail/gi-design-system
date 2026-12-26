#!/usr/bin/env node
// G11 license inventory. Walks the installed dependency trees that the GI packages and the web bundles actually
// ship (production dependencies), plus the development tooling, and reads each package's declared license.
// An unknown or non-allowlisted license in a distributed tree FAILS the gate; tooling is inventoried and flagged.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// GI_EVIDENCE_DIR redirects the evidence of a verification run (scripts/gates/isolated.mjs); the versioned
// evidence in acceptance/evidence is written by scripts/gates/run.mjs.
const evidenceDir = process.env.GI_EVIDENCE_DIR ? resolvePath(process.env.GI_EVIDENCE_DIR) : join(root, 'acceptance/evidence');
// Permissive or weak-copyleft licenses with no fee. MPL-2.0 only for unmodified files; OFL-1.1 for fonts.
export const ALLOWED = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'CC0-1.0', 'BlueOak-1.0.0', 'OFL-1.1', 'MPL-2.0', 'Python-2.0', 'CC-BY-4.0', 'Unlicense']);
const OWN = /^(@gi\/|gi-pilot$|gi-shell-web$|gi-design-system$)/;

const licenseOf = (pkg) => {
  const l = pkg.license ?? pkg.licenses;
  if (typeof l === 'string') return l;
  if (Array.isArray(l)) return l.map((x) => x.type ?? x).join(' OR ');
  if (l && typeof l === 'object') return l.type;
  return 'UNKNOWN';
};
const accepted = (expr) => expr.replace(/[()]/g, '').split(/\s+OR\s+/).some((alt) => alt.split(/\s+AND\s+/).every((x) => ALLOWED.has(x.trim())));

function resolve(name, fromDir, top) {
  for (let d = fromDir; ; d = dirname(d)) {
    const p = join(d, 'node_modules', name, 'package.json');
    if (existsSync(p)) return p;
    if (d === top || dirname(d) === d) return undefined;
  }
}

/** Production closure of a package.json, resolved through node_modules like Node does. */
export function closure(pkgJson, top) {
  const seen = new Map();
  const visit = (file, via) => {
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    const id = `${pkg.name}@${pkg.version}`;
    if (seen.has(id)) return;
    seen.set(id, { name: pkg.name, version: pkg.version, license: licenseOf(pkg), via, own: OWN.test(pkg.name ?? '') });
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
      const f = resolve(dep, dirname(file), top);
      if (f) visit(f, id); else if (!(pkg.optionalDependencies ?? {})[dep]) seen.set(`${dep}@MISSING`, { name: dep, version: 'MISSING', license: 'UNKNOWN', via: id });
    }
  };
  visit(pkgJson, null);
  return [...seen.values()];
}

export function inventory() {
  const distributed = {};
  for (const p of ['dtcg', 'theme-build', 'tokens', 'theme-engine', 'components', 'branding', 'shell']) distributed[`@gi/${p}`] = closure(join(root, 'packages', p, 'package.json'), root);
  // The web bundles (pilot, Shell) are distributed too: without their installed tree the inventory is incomplete (FAIL).
  const problems = [];
  for (const [app, build] of [['pilot', 'build:pilot'], ['shell', 'build:shell']]) {
    const dir = join(root, 'apps', app);
    if (!existsSync(join(dir, 'node_modules'))) { problems.push(`apps/${app}: dependencies not installed (run npm run ${build}); the bundle tree cannot be inventoried`); continue; }
    distributed[`apps/${app} (bundle)`] = closure(join(dir, 'package.json'), dir);
    // Every third-party package in a bundle ships its full license text next to it.
    for (const x of distributed[`apps/${app} (bundle)`]) {
      if (!x.own && !existsSync(join(dir, 'dist/licenses', `${x.name.replace('/', '__')}.LICENSE.txt`))) problems.push(`apps/${app}: no license text for ${x.name} in dist/licenses`);
    }
  }
  const tooling = [];
  const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const devNames = new Set(Object.keys(rootPkg.devDependencies ?? {}));
  for (const p of ['dtcg', 'theme-build', 'tokens', 'theme-engine', 'components', 'branding', 'shell']) for (const d of Object.keys(JSON.parse(readFileSync(join(root, 'packages', p, 'package.json'), 'utf8')).devDependencies ?? {})) devNames.add(d);
  for (const n of [...devNames].sort()) {
    if (OWN.test(n)) continue;
    const f = resolve(n, root, root);
    if (!f) { tooling.push({ name: n, version: 'MISSING', license: 'UNKNOWN' }); continue; }
    const pkg = JSON.parse(readFileSync(f, 'utf8'));
    tooling.push({ name: n, version: pkg.version, license: licenseOf(pkg) });
  }
  // Toolchains used to verify native adapters; not distributed.
  const toolchains = [
    { name: 'Kotlin compiler', version: '2.4.21', license: 'Apache-2.0', use: 'G08 (local y CI)' },
    { name: 'Swift toolchain (Linux)', version: '6.4.3', license: 'Apache-2.0', use: 'G08 (local y CI)' },
    { name: 'Eclipse Temurin JDK', version: '17', license: 'GPL-2.0-with-classpath-exception', use: 'G08 en CI' },
    { name: 'Oracle JDK', version: '17.0.18', license: 'Oracle Technology Network License (sin costo solo para desarrollo y pruebas)', use: 'G08 local, preinstalado; no apto como dependencia de producción ni de CI', attention: true },
    { name: 'Android SDK platform', version: 'android-31', license: 'Android Software Development Kit License', use: 'compilación del consumidor Android (local)' },
    { name: 'Playwright browsers', version: 'chromium-1255, firefox-1572, webkit-2388', license: 'BSD-3-Clause / MPL-2.0 / BSD-2-Clause (navegadores de prueba)', use: 'G06/G07/G10' },
  ];
  for (const [k, list] of Object.entries(distributed)) for (const x of list) if (!x.own && !accepted(x.license)) problems.push(`${k}: ${x.name}@${x.version} — ${x.license}`);
  const toolingFlags = tooling.filter((x) => !accepted(x.license)).map((x) => `${x.name}@${x.version} — ${x.license}`);
  return { distributed, tooling, toolchains, problems, toolingFlags };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const inv = inventory();
  const status = inv.problems.length ? 'FAIL' : 'PASS';
  const summary = Object.fromEntries(Object.entries(inv.distributed).map(([k, l]) => [k, l.filter((x) => !x.own).map((x) => `${x.name}@${x.version} ${x.license}`)]));
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, 'g11-licenses.json'), `${JSON.stringify({ gate: 'G11', status, allowed: [...ALLOWED], distributedThirdParty: summary, problems: inv.problems, tooling: inv.tooling, toolingFlags: inv.toolingFlags, toolchains: inv.toolchains, paidServices: { declared: 'ninguno', verification: 'declaración del inventario: no hay una comprobación automática de servicios contratados' } }, null, 2)}\n`);
  console.log(`G11 licenses: ${status}`);
  for (const [k, l] of Object.entries(summary)) console.log(`  ${k}: ${l.length ? l.join(', ') : '(sin terceros)'}`);
  if (inv.problems.length) console.log(`  problems:\n    ${inv.problems.join('\n    ')}`);
  if (inv.toolingFlags.length) console.log(`  tooling to review:\n    ${inv.toolingFlags.join('\n    ')}`);
  if (status === 'FAIL') process.exit(1);
}

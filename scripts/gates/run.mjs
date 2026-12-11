#!/usr/bin/env node
// Executable gates G01–G12 (DESIGN-03 §acceptance). Every status comes from something executed in this run:
// node tests (JSONL reporter), Playwright (JSON reporter), the DTCG conformance run, native golden values, the API
// diff and the license inventory. A gate without its runner or approval is BLOCKED, never PASS.
//   node scripts/gates/run.mjs [--skip-e2e] [--skip-native]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ev = join(root, 'acceptance/evidence');
mkdirSync(ev, { recursive: true });
const flag = (f) => process.argv.includes(f);
const win = process.platform === 'win32';
const step = (label, cmd, args, opts = {}) => {
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, shell: win && /^(npm|npx)$/.test(cmd), ...opts });
  console.log(`· ${label}: exit ${r.status} (${Math.round((Date.now() - t) / 1000)} s)`);
  return r;
};
const json = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : undefined);

// 0. Evidence from earlier runs is removed first: every gate reads only what this run produced.
for (const f of ['node-tests.jsonl', 'playwright-results.json', 'g01-dtcg-conformance.json', 'g08-native.json', 'g09-api-diff.json', 'g10-performance.json', 'g11-licenses.json', 'gates.json']) rmSync(join(ev, f), { force: true });
const startedAt = Date.now();
// The tree is checked at the start and at the end: a change made and reverted during the run is still detected by HEAD.
const treeState = () => ({ head: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim(), dirty: spawnSync('git', ['status', '--porcelain', '--', ':!acceptance/evidence'], { cwd: root, encoding: 'utf8' }).stdout.trim() !== '' });
const treeAtStart = treeState();

// 1. Build and node tests.
const build = step('build', 'npm', ['run', 'build']);
if (build.status !== 0) { console.error(build.stdout.slice(-3000), build.stderr.slice(-3000)); process.exit(1); }
const jsonl = join(ev, 'node-tests.jsonl');
const nodeRun = step('node tests', process.execPath, ['--conditions=gi-source', '--test', `--test-reporter=${pathToFileURL(join(root, 'scripts/conformance/reporter.mjs')).href}`, `--test-reporter-destination=${jsonl}`, '--test-reporter=dot', '--test-reporter-destination=stdout', 'packages/*/test/*.test.ts', 'scripts/gates/test/*.test.mjs']);
const nodeTests = readFileSync(jsonl, 'utf8').trim().split('\n').filter(Boolean).map((l) => ({ ...JSON.parse(l), runner: 'node' }));

// 2. Conformance (G01), API diff (G09), licenses (G11).
const g01 = step('G01 DTCG conformance', process.execPath, ['scripts/conformance/run.mjs']);
const pilot = step('pilot build (installed packages)', process.execPath, ['apps/pilot/scripts/build.mjs']);
const apiDiff = step('G09 API diff', process.execPath, ['scripts/gates/api-diff.mjs']);
const lic = step('G11 licenses', process.execPath, ['scripts/gates/licenses.mjs']);

// 3. Browsers (G05–G07, G09, G10, G12).
let e2eTests = [];
let e2eRan = false;
let e2eProblem;
if (!flag('--skip-e2e') && pilot.status === 0) {
  const pwRun = step('playwright (chromium, firefox, webkit)', 'npx', ['playwright', 'test']);
  const pw = json(join(ev, 'playwright-results.json'));
  if (!pw) e2eProblem = `Playwright produced no results (exit ${pwRun.status})`;
  else {
    e2eRan = true;
    const walk = (s, path) => {
      for (const spec of s.specs ?? []) for (const t of spec.tests) e2eTests.push({ name: `${[...path, spec.title].join(' › ')}`, project: t.projectName, status: t.status === 'expected' ? 'PASS' : t.status === 'skipped' ? 'SKIP' : t.status === 'flaky' ? 'FLAKY' : 'FAIL', runner: 'playwright' });
      for (const c of s.suites ?? []) walk(c, [...path, c.title]);
    };
    for (const s of pw.suites) walk(s, []);
    const projects = new Set(e2eTests.map((t) => t.project));
    const missing = ['chromium', 'firefox', 'webkit'].filter((p) => !projects.has(p));
    if (missing.length) e2eProblem = `browser projects not run: ${missing.join(', ')}`;
    else if (pwRun.status !== 0 && !e2eTests.some((t) => t.status === 'FAIL' || t.status === 'FLAKY')) e2eProblem = `Playwright exited ${pwRun.status} without a failing test (infrastructure error)`;
  }
} else if (!flag('--skip-e2e')) e2eProblem = 'pilot build failed';

// Required scenarios: a gate is PASS only when each listed scenario has an executed, passing test (not just any tag).
const REQUIRED = {
  G02: [/cycles, missing aliases/, /collisions/, /comp→sys→ref/, /oracle/, /64 permutations/],
  G03: [/cannot write status/, /undeclared context/, /owns/],
  G04: [/every declared pair passes/, /blocks publication/, /not published/],
  G05: [/four color contexts/, /integrity failure/, /cancelled load/, /rapid tenant switching/, /during a tenant switch/, /dispose releases/, /preference precedence/],
  G06: [/axe WCAG 2\.2 AA/, /keyboard/, /zoom\/reflow/, /RTL/, /motion/, /forced colors/, /dangerous action/, /language:/, /motion is perceptible/],
  G07: [/tenant A cannot read/, /row level security/, /SSR/, /portals of two tenants/, /tenant B cannot read/, /two brands at once/, /tenant logos/, /loadAsset re-hashes/, /reference catalog proxy/, /reference catalog consumer/],
  G09: [/two clean builds/, /installed packages/, /every kind of change/, /deterministic/],
  G12: [/rollback/, /exactly one wins/, /matches its sha256/],
};
// Requirements of the gate that no test covers yet: the gate is PARTIAL, never PASS.
const NOT_COVERED = {
  G09: ['consumidor de la versión previa: no existe una versión publicada anterior a 0.1.0; la línea base del diff es el propio build'],
};

// 4. Native adapters (G08).
const nativeRun = flag('--skip-native') ? undefined : step('G08 native golden values', process.execPath, ['scripts/native/run.mjs']);

// 5. Gate evaluation.
const all = [...nodeTests, ...e2eTests];
const tagged = (g) => all.filter((t) => t.name.includes(`[${g}]`));
const fromTests = (g, { needE2e = false } = {}) => {
  if (needE2e && e2eProblem) return { status: 'FAIL', reason: e2eProblem };
  const ts = tagged(g);
  const fail = ts.filter((t) => t.status === 'FAIL' || t.status === 'FLAKY');
  // A skip is acceptable only when the same test passed in another browser (e.g. forced-colors emulation is Chromium-only).
  const badSkip = ts.filter((t) => t.status === 'SKIP' && !ts.some((o) => o.name === t.name && o.status === 'PASS'));
  const counts = { tests: ts.length, pass: ts.filter((t) => t.status === 'PASS').length, fail: fail.length, skip: ts.filter((t) => t.status === 'SKIP').length, node: ts.filter((t) => t.runner === 'node').length, browser: ts.filter((t) => t.runner === 'playwright').length };
  if (needE2e && !e2eRan) return { status: 'NOT_RUN', reason: 'browser tests skipped (--skip-e2e)', ...counts };
  if (!ts.length) return { status: 'FAIL', reason: 'no executed test carries this gate tag', ...counts };
  if (fail.length || badSkip.length) return { status: 'FAIL', failures: [...fail, ...badSkip].map((t) => `${t.project ?? 'node'}: ${t.name}`).slice(0, 20), ...counts };
  const missing = (REQUIRED[g] ?? []).filter((re) => !ts.some((t) => t.status === 'PASS' && re.test(t.name))).map(String);
  if (missing.length) return { status: 'FAIL', reason: `required scenarios without a passing test: ${missing.join(', ')}`, ...counts };
  if (NOT_COVERED[g]) return { status: 'PARTIAL', notCovered: NOT_COVERED[g], ...counts };
  return { status: 'PASS', ...counts };
};
const gates = {};
const g01e = json(join(ev, 'g01-dtcg-conformance.json'));
gates.G01 = { status: g01.status === 0 && g01e?.status === 'PASS' ? 'PASS' : 'FAIL', summary: g01e?.summary };
gates.G02 = fromTests('G02');
gates.G03 = fromTests('G03');
gates.G04 = fromTests('G04');
gates.G05 = fromTests('G05', { needE2e: true });
gates.G06 = fromTests('G06', { needE2e: true });
gates.G07 = fromTests('G07', { needE2e: true });
const g08 = json(join(ev, 'g08-native.json'));
if (flag('--skip-native')) gates.G08 = { status: 'NOT_RUN' };
else if (!g08) gates.G08 = { status: 'FAIL', reason: `no G08 evidence produced (exit ${nativeRun.status})` };
else {
  const r = g08.results;
  const failed = nativeRun.status !== 0 || Object.values(r).some((x) => x.status !== 'PASS');
  const device = r.android?.device;
  const blocked = [...(device?.status === 'PASS' ? [] : [`Android: binding Compose en dispositivo/emulador — ${device?.status ?? 'sin resultado'}${device?.reason ? ` (${device.reason})` : ''}`]), 'iOS/SwiftUI: requiere un Mac autorizado (SDK de iOS solo en macOS)'];
  gates.G08 = { status: failed ? 'FAIL' : 'BLOCKED', verified: { web: 'G06 (Playwright)', kotlinJvm: r.android?.status, androidClasspath: r.android?.androidClasspath?.status, androidCompose: device?.status === 'PASS' ? `PASS (${device.tests.length} pruebas instrumentadas · ${device.device})` : device?.status, swiftLinux: r.swift?.status, swiftuiBindingMappingLinux: r.swift?.swiftui?.mapping?.status, negativeControl: [r.android?.negativeControl, r.swift?.negativeControl] }, checksPerLanguage: g08.checksPerLanguage, blocked };
}
const t09 = fromTests('G09', { needE2e: true });
gates.G09 = { ...t09, apiDiff: json(join(ev, 'g09-api-diff.json'))?.summary, status: apiDiff.status !== 0 ? 'FAIL' : t09.status };
const g10 = json(join(ev, 'g10-performance.json'));
gates.G10 = e2eProblem ? { status: 'FAIL', reason: e2eProblem } : !e2eRan ? { status: 'NOT_RUN' } : !g10 ? { status: 'FAIL', reason: 'no G10 evidence produced by this run' } : { status: g10?.engine?.pass && g10.switch.nextFrameP95Ms <= g10.switch.budgetP95Ms ? 'PASS' : 'FAIL', engineGzipBytes: g10?.engine?.gzipBytes, budgetGzipBytes: g10?.engine?.budgetGzipBytes, switchP95Ms: g10?.switch?.nextFrameP95Ms, budgetP95Ms: g10?.switch?.budgetP95Ms, environment: g10?.environment };
gates.G11 = { status: lic.status === 0 ? 'PASS' : 'FAIL', evidence: 'acceptance/evidence/g11-licenses.json', attention: json(join(ev, 'g11-licenses.json'))?.toolchains.filter((x) => x.attention).map((x) => `${x.name} ${x.version}: ${x.use}`) };
// G12: technical part (rollback/publication tests and checksums of what was tested) plus the release preconditions.
const t12 = fromTests('G12', { needE2e: true });
const sums = readFileSync(join(root, 'packages/tokens/dist/SHA256SUMS'), 'utf8').trim().split('\n').map((l) => l.split(/\s+\*?/));
const badSums = sums.filter(([h, p]) => createHash('sha256').update(readFileSync(join(root, 'packages/tokens/dist', p))).digest('hex') !== h).map(([, p]) => p);
const index = json(join(root, 'packages/tokens/dist/themes/index.json'));
const treeAtEnd = treeState();
const head = treeAtEnd.head;
const dirty = treeAtStart.dirty || treeAtEnd.dirty || treeAtStart.head !== treeAtEnd.head;
const release = [dirty && 'árbol de trabajo modificado: la evidencia no corresponde a un commit', index?.gi?.status !== 'approved' && `paleta GI ${index?.gi?.status ?? '?'}: falta la tabla Crimson aprobada`, 'aprobación humana final pendiente (no se fabrica)'].filter(Boolean);
// Evidence from a dirty tree does not belong to a commit: G12 is FAIL, not merely blocked.
gates.G12 = { status: t12.status === 'FAIL' || badSums.length || dirty ? 'FAIL' : 'BLOCKED', tests: t12, checksums: badSums.length ? { status: 'FAIL', mismatched: badSums } : { status: 'PASS', files: sums.length }, commit: head, workingTreeClean: !dirty, blockedBy: release };

const order = Object.keys(gates);
const report = { generatedAt: new Date().toISOString(), durationSeconds: Math.round((Date.now() - startedAt) / 1000), commit: head, workingTreeClean: !dirty, node: process.version, platform: `${process.platform} ${process.arch}`, nodeTests: { total: nodeTests.length, fail: nodeTests.filter((t) => t.status === 'FAIL').length, exit: nodeRun.status }, browserTests: e2eRan ? { total: e2eTests.length, pass: e2eTests.filter((t) => t.status === 'PASS').length, skip: e2eTests.filter((t) => t.status === 'SKIP').length, fail: e2eTests.filter((t) => t.status === 'FAIL' || t.status === 'FLAKY').length } : 'NOT_RUN', gates };
writeFileSync(join(ev, 'gates.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nGates @ ${head.slice(0, 7)}${dirty ? ' (working tree modified)' : ''}`);
for (const g of order) {
  const x = gates[g];
  const t = typeof x.tests === 'object' ? x.tests : x;
  const detail = x.reason ?? (typeof t.tests === 'number' ? `${t.pass}/${t.tests} tests${t.skip ? `, ${t.skip} skip` : ''}` : '');
  console.log(`  ${g}  ${x.status.padEnd(8)} ${detail}${x.notCovered ? ` — sin cubrir: ${x.notCovered.join('; ')}` : ''}${x.blockedBy ? ` — ${x.blockedBy.join('; ')}` : ''}${x.blocked ? ` — ${x.blocked.join('; ')}` : ''}${x.failures ? `\n      ${x.failures.join('\n      ')}` : ''}`);
}
if (Object.values(gates).some((x) => x.status === 'FAIL') || nodeRun.status !== 0) process.exit(1);

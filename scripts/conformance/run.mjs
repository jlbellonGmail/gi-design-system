#!/usr/bin/env node
// G01 — DTCG 2025.10 conformance gate.
// 1. Re-extracts the normative statements and fails if the committed list is stale.
// 2. Runs every conformance test (official suite + tagged GI tests) with the JSONL reporter.
// 3. Checks contracts/dtcg-conformance-matrix.json against the executed results:
//    every normative statement is classified; every required/recommended statement and every MAY declared
//    "supported" has at least one executed, passing test tagged with its id; no tagged test failed;
//    nothing is marked not-applicable without a reason, and no MUST is marked optional or not-applicable.
// Writes acceptance/evidence/g01-dtcg-conformance.json. Exit 0 = PASS, 1 = FAIL.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// GI_EVIDENCE_DIR redirects the evidence of a verification run (scripts/gates/isolated.mjs); the versioned
// evidence in acceptance/evidence is written by scripts/gates/run.mjs.
const evidenceDir = process.env.GI_EVIDENCE_DIR ? resolve(process.env.GI_EVIDENCE_DIR) : join(root, 'acceptance/evidence');
const rel = (p) => relative(root, p).replace(/\\/g, '/');
const fail = [];

const extract = spawnSync(process.execPath, [join(root, 'scripts/conformance/extract-normative.mjs'), '--check'], { encoding: 'utf8' });
if (extract.status !== 0) fail.push(extract.stderr.trim() || 'normative statements stale');

const TEST_DIRS = ['packages/dtcg/test', 'packages/theme-build/test', 'packages/tokens/test'];
const files = TEST_DIRS.map((d) => join(root, d)).filter(existsSync)
  .flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.mjs')).map((f) => join(d, f)));
const out = join(tmpdir(), `gi-g01-${process.pid}.jsonl`);
const run = spawnSync(process.execPath, ['--conditions=gi-source', '--test', `--test-reporter=${pathToFileURL(join(root, 'scripts/conformance/reporter.mjs')).href}`, `--test-reporter-destination=${out}`, ...files], { cwd: root, encoding: 'utf8' });
if (!existsSync(out)) { console.error(run.stderr || run.stdout); process.exit(1); }
const results = readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
rmSync(out, { force: true });

const statements = JSON.parse(readFileSync(join(root, 'contracts/dtcg-normative-statements.json'), 'utf8')).statements;
const matrix = JSON.parse(readFileSync(join(root, 'contracts/dtcg-conformance-matrix.json'), 'utf8'));
const entries = new Map(matrix.requirements.map((r) => [r.id, r]));
const ALLOWED = new Set(['required', 'recommended', 'optional', 'definition', 'informative', 'not-applicable']);
const level = (kw) => (kw.some((k) => k.startsWith('MUST')) ? 'MUST' : kw.some((k) => k.startsWith('SHOULD')) ? 'SHOULD' : 'MAY');

const report = [];
for (const s of statements) {
  const e = entries.get(s.id);
  if (!e) { fail.push(`${s.id}: missing from the matrix`); continue; }
  entries.delete(s.id);
  const tagged = results.filter((r) => r.name.includes(`[${s.id}]`));
  const suite = (e.suite ?? []).map((id) => results.find((r) => r.name === id) ?? { name: id, status: 'MISSING' });
  const tests = [...tagged, ...suite];
  const lv = level(s.keywords);
  let status;
  if (!ALLOWED.has(e.applicability)) fail.push(`${s.id}: unknown applicability ${e.applicability}`);
  if (e.applicability === 'definition' || e.applicability === 'informative') {
    // Only statements the vendored report marks informative (note, example, informative section) may be informative,
    // and only the BCP 14 boilerplate of the conformance sections may be a definition.
    if (e.applicability === 'informative' && !s.informative) fail.push(`${s.id}: normative statement classified informative`);
    if (e.applicability === 'definition' && !/\.x\d+-conformance\.\d+$/.test(s.id)) fail.push(`${s.id}: only conformance-section boilerplate may be a definition`);
    // Tests tagged on an informative statement still have to pass.
    if (tests.some((t) => t.status !== 'PASS')) fail.push(`${s.id}: ${tests.filter((t) => t.status !== 'PASS').map((t) => `${t.name} ${t.status}`).join('; ')}`);
    status = 'INFORMATIVE';
  }
  else if (e.applicability === 'not-applicable') {
    if (!e.reason) fail.push(`${s.id}: not-applicable without a reason`);
    if (lv === 'MUST' && !s.informative) fail.push(`${s.id}: a MUST statement cannot be not-applicable`);
    status = 'NOT_APPLICABLE';
  } else if (e.applicability === 'optional' && e.support === 'not-supported') {
    if (lv !== 'MAY') fail.push(`${s.id}: only MAY statements may be declared not-supported (level ${lv})`);
    if (!e.reason) fail.push(`${s.id}: not-supported without a reason`);
    status = 'NOT_SUPPORTED';
  } else {
    if (e.applicability === 'optional' && lv !== 'MAY') fail.push(`${s.id}: ${lv} statement classified optional`);
    if (e.applicability === 'recommended' && lv === 'MUST') fail.push(`${s.id}: MUST statement classified recommended`);
    if (!tests.length) { fail.push(`${s.id}: no executed test`); status = 'FAIL'; }
    else if (tests.some((t) => t.status !== 'PASS')) { fail.push(`${s.id}: ${tests.filter((t) => t.status !== 'PASS').map((t) => `${t.name} ${t.status}`).join('; ')}`); status = 'FAIL'; }
    else status = 'PASS';
  }
  report.push({ id: s.id, level: lv, normative: !s.informative, applicability: e.applicability, ...(e.support ? { support: e.support } : {}), status, tests: tests.map((t) => ({ name: t.name, file: t.file ?? null, status: t.status })), ...(e.reason ? { reason: e.reason } : {}), ...(e.note ? { note: e.note } : {}) });
}
for (const id of entries.keys()) fail.push(`${id}: in the matrix but not a statement of the vendored reports`);
const unexpected = results.filter((r) => r.status === 'FAIL');
for (const r of unexpected) if (!fail.some((f) => f.includes(r.name))) fail.push(`test failed: ${r.name} (${r.file})`);

const count = (st) => report.filter((r) => r.status === st).length;
const summary = { statements: report.length, PASS: count('PASS'), FAIL: count('FAIL'), NOT_SUPPORTED: count('NOT_SUPPORTED'), NOT_APPLICABLE: count('NOT_APPLICABLE'), INFORMATIVE: count('INFORMATIVE'), testsExecuted: results.length, testsFailed: unexpected.length };
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).stdout.trim() !== '';
const evidence = {
  gate: 'G01', status: fail.length ? 'FAIL' : 'PASS', edition: '2025.10',
  subject: { commit: head, workingTreeDirty: dirty, sources: Object.fromEntries([...files, ...readdirSync(join(root, 'packages/dtcg/src')).map((f) => join(root, 'packages/dtcg/src', f))].sort().map((f) => [rel(f), hash(f)])) },
  environment: { node: process.version, platform: process.platform },
  generatedAt: new Date().toISOString(),
  summary, failures: fail, requirements: report,
};
mkdirSync(evidenceDir, { recursive: true });
writeFileSync(join(evidenceDir, 'g01-dtcg-conformance.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`G01 ${evidence.status} ${JSON.stringify(summary)}`);
for (const f of fail.slice(0, 40)) console.log(`  - ${f}`);
if (fail.length > 40) console.log(`  … ${fail.length - 40} more`);
process.exit(fail.length ? 1 : 0);

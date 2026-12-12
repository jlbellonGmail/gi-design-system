#!/usr/bin/env node
// Verifies one GitHub Actions run of .github/workflows/ci.yml as acceptance evidence for the browser gates G05–G07 of
// one exact commit, and judges those gates with the same criteria as the local runner (criteria.mjs).
//
// Accepted as the acceptance environment of the web tests by human decision (12/12/2026, spec 002). Nothing is taken
// on trust: the run must be a push run of exactly that commit (a pull_request run tests a merge commit), every job of
// the workflow at that commit must have succeeded, the workflow must run the commands the gates need, Playwright must
// run with retries 0 in the three browsers and its JSON report (downloaded from the run) must name the commit and the
// run. Skips are listed with the reason recorded by the test itself. A skip is never counted as a pass.
//
//   node scripts/gates/ci-acceptance.mjs --run <id> [--sha <rev>]     (default: HEAD)
// Writes <evidence>/ci-acceptance-<id>.json (GI_EVIDENCE_DIR redirects it). Exit 0 only if every check passes and
// G05, G06 and G07 are PASS.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateGate, scenarioMatrix } from './criteria.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const evidenceDir = process.env.GI_EVIDENCE_DIR ? resolve(process.env.GI_EVIDENCE_DIR) : join(root, 'acceptance/evidence');
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const runId = arg('--run');
if (!/^\d+$/.test(runId ?? '')) { console.error('usage: node scripts/gates/ci-acceptance.mjs --run <id> [--sha <rev>]'); process.exit(2); }

const sh = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} → exit ${r.status}: ${(r.stderr || r.stdout).trim().slice(0, 500)}`);
  return r.stdout;
};
const sha = sh('git', ['rev-parse', '--verify', `${arg('--sha') ?? 'HEAD'}^{commit}`]).trim();
const repo = sh('git', ['remote', 'get-url', 'origin']).trim().match(/github\.com[:/](.+?)(?:\.git)?$/)?.[1];
if (!repo) throw new Error('origin is not a GitHub remote');
const atSha = (path) => sh('git', ['show', `${sha}:${path}`]);

const checks = [];
const check = (name, ok, detail) => { checks.push({ check: name, ok: !!ok, ...(detail === undefined ? {} : { detail }) }); return !!ok; };

// 1. The run: a completed, successful push run of this exact commit and of this workflow.
const run = JSON.parse(sh('gh', ['api', `repos/${repo}/actions/runs/${runId}`]));
check('run completed and successful', run.status === 'completed' && run.conclusion === 'success', `${run.status}/${run.conclusion}`);
check('push event (a pull_request run tests a merge commit, not the commit)', run.event === 'push', run.event);
check('run head is the evaluated commit', run.head_sha === sha, run.head_sha);
check('workflow is .github/workflows/ci.yml', run.path === '.github/workflows/ci.yml', run.path);

// 2. The workflow at that commit runs what the gates need; every one of its jobs succeeded.
const workflow = atSha('.github/workflows/ci.yml');
const required = ['npm test', 'npx playwright install --with-deps chromium firefox webkit', 'npx playwright test', 'packages/branding/test/postgres-real.ci.ts', 'packages/branding/test/supabase.ci.ts'];
check('workflow runs the required commands', required.every((c) => workflow.includes(c)), required.filter((c) => !workflow.includes(c)));
const declaredJobs = (workflow.match(/^\s+runs-on:/gm) ?? []).length;
const jobs = JSON.parse(sh('gh', ['api', `repos/${repo}/actions/runs/${runId}/jobs?per_page=100`])).jobs;
check('every job of the workflow ran and succeeded', jobs.length === declaredJobs && jobs.every((j) => j.conclusion === 'success'), `${jobs.filter((j) => j.conclusion === 'success').length}/${declaredJobs}`);
const pwConfig = atSha('playwright.config.ts');
check('Playwright: retries 0 and the three browsers configured', /\bretries:\s*0\b/.test(pwConfig) && ['chromium', 'firefox', 'webkit'].every((p) => pwConfig.includes(`name: '${p}'`)));

// 3. Logs: each job checked out this commit; node test results and totals are read from them.
const log = sh('gh', ['run', 'view', runId, '-R', repo, '--log']).split('\n').map((l) => {
  const [job, , rest = ''] = l.split('\t');
  return { job, text: rest.replace(/^﻿?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, '') };
});
const jobLog = (name) => log.filter((l) => l.job === name).map((l) => l.text);
check('every job checked out the commit', jobs.every((j) => jobLog(j.name).some((t) => t.trim() === sha)), jobs.filter((j) => !jobLog(j.name).some((t) => t.trim() === sha)).map((j) => j.name));
const totals = {};
for (const j of jobs) {
  const t = {};
  for (const line of jobLog(j.name)) { const m = line.match(/^ℹ (tests|pass|fail|cancelled|skipped|todo) (\d+)$/); if (m) t[m[1]] = (t[m[1]] ?? 0) + Number(m[2]); }
  if (Object.keys(t).length) totals[j.name] = t;
}
check('node test runs: no failure, cancellation or skip', Object.keys(totals).length > 0 && Object.values(totals).every((t) => t.fail === 0 && t.cancelled === 0 && t.skipped === 0 && t.pass === t.tests), totals);
// The node tests the local runner uses (`npm test`: packages/*/test/*.test.ts and scripts/gates/test).
const nodeJob = jobs.find((j) => j.steps?.some((s) => s.name === 'Run npm test'));
const nodeTests = [];
if (check('node job found', nodeJob)) {
  let inStep = false;
  for (const line of jobLog(nodeJob.name)) {
    if (line.startsWith('##[group]Run ')) inStep = line === '##[group]Run npm test';
    if (!inStep) continue;
    const m = line.match(/^\s*(✔|✖|﹣)\s+(.*?)(?:\s+\([\d.]+m?s\))?(?:\s+#\s.*)?$/);
    if (m) nodeTests.push({ name: m[2], status: m[1] === '✔' ? 'PASS' : m[1] === '✖' ? 'FAIL' : 'SKIP', runner: 'node' });
  }
  check('node test results read from the log', nodeTests.some((t) => /\[G0\d\]/.test(t.name)), nodeTests.length);
}

// 4. Playwright JSON report, downloaded from the run.
const tmp = mkdtempSync(join(tmpdir(), 'gi-ci-'));
let pw;
try {
  sh('gh', ['run', 'download', runId, '-R', repo, '-n', 'evidence-browsers', '-D', tmp]);
  const p = join(tmp, 'acceptance/evidence/playwright-results.json');
  if (existsSync(p)) pw = JSON.parse(readFileSync(p, 'utf8'));
} finally { rmSync(tmp, { recursive: true, force: true }); }
const e2eTests = [];
let e2eProblem;
if (check('Playwright report present in the run artifacts', pw)) {
  check('report names the commit and the run', pw.config?.metadata?.ci?.commitHash === sha && pw.config?.metadata?.ci?.buildHref?.endsWith(`/runs/${runId}`), pw.config?.metadata?.ci);
  check('report: retries 0 in every project', pw.config.projects.every((p) => p.retries === 0), pw.config.projects.map((p) => `${p.name}:${p.retries}`));
  const walk = (s, path) => {
    for (const spec of s.specs ?? []) for (const t of spec.tests) e2eTests.push({ name: [...path, spec.title].join(' › '), project: t.projectName, status: t.status === 'expected' ? 'PASS' : t.status === 'skipped' ? 'SKIP' : t.status === 'flaky' ? 'FLAKY' : 'FAIL', runner: 'playwright', reason: t.status === 'skipped' ? t.annotations?.find((a) => a.type === 'skip')?.description : undefined });
    for (const c of s.suites ?? []) walk(c, [...path, c.title]);
  };
  for (const s of pw.suites) walk(s, []);
  const missing = ['chromium', 'firefox', 'webkit'].filter((p) => !e2eTests.some((t) => t.project === p));
  if (missing.length) e2eProblem = `browser projects not run: ${missing.join(', ')}`;
  check('report: three browsers, no unexpected or flaky result', !missing.length && pw.stats.unexpected === 0 && pw.stats.flaky === 0, pw.stats);
} else e2eProblem = 'no Playwright report in the run';

// 5. Gates, judged as the local runner judges them.
const all = [...nodeTests, ...e2eTests];
const gates = {};
for (const g of ['G05', 'G06', 'G07']) gates[g] = { ...evaluateGate(g, all, { needE2e: true, e2eRan: !!pw, e2eProblem }), scenarios: scenarioMatrix(g, all) };
const skipped = e2eTests.filter((t) => t.status === 'SKIP').map((t) => ({ project: t.project, test: t.name, reason: t.reason ?? null, passedInAnotherBrowser: e2eTests.some((o) => o.name === t.name && o.status === 'PASS') }));
check('every skip records its reason', skipped.every((s) => s.reason), skipped.filter((s) => !s.reason));

const ok = checks.every((c) => c.ok) && Object.values(gates).every((g) => g.status === 'PASS');
const out = {
  status: ok ? 'PASS' : 'FAIL',
  scope: 'G05–G07 judged on GitHub Actions (Linux) by human decision of 12/12/2026 (spec 002). Local results are recorded separately and are not replaced.',
  commit: sha,
  run: { id: Number(runId), url: run.html_url, event: run.event, attempt: run.run_attempt, createdAt: run.created_at, workflow: run.path },
  jobs: jobs.map((j) => ({ name: j.name, conclusion: j.conclusion })),
  nodeTotals: totals,
  playwright: pw ? { stats: { expected: pw.stats.expected, skipped: pw.stats.skipped, unexpected: pw.stats.unexpected, flaky: pw.stats.flaky }, workers: pw.config.metadata?.actualWorkers ?? pw.config.workers, version: pw.config.version } : null,
  skipped,
  gates,
  checks,
};
mkdirSync(evidenceDir, { recursive: true });
const file = join(evidenceDir, `ci-acceptance-${runId}.json`);
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
for (const c of checks) console.log(`${c.ok ? '✔' : '✖'} ${c.check}${c.ok ? '' : ` — ${JSON.stringify(c.detail)}`}`);
for (const [g, r] of Object.entries(gates)) console.log(`${g}: ${r.status} (${r.pass}/${r.tests} PASS, ${r.skip ?? 0} SKIP; node ${r.node}, browser ${r.browser})${r.reason ? ` — ${r.reason}` : ''}`);
console.log(`skipped: ${skipped.length}${pw ? ` · Playwright ${pw.stats.expected} PASS / ${pw.stats.skipped} skipped / ${pw.stats.unexpected} failed` : ''}`);
console.log(`${out.status}: run ${runId} on ${sha.slice(0, 7)} → ${file}`);
process.exit(ok ? 0 : 1);

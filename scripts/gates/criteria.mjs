// Acceptance criteria of the test-based gates, shared by the local runner (run.mjs) and the CI evidence verifier
// (ci-acceptance.mjs) so that both judge the same scenarios with the same rules.

// Required scenarios: a gate is PASS only when each listed scenario has an executed, passing test (not just any tag).
export const REQUIRED = {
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
export const NOT_COVERED = {
  G09: ['consumidor de la versión previa: no existe una versión publicada anterior a 0.1.0; la línea base del diff es el propio build'],
};

/**
 * Judges one gate from executed tests ({ name, status: PASS|FAIL|SKIP|FLAKY, runner: node|playwright, project? }).
 * A skip is acceptable only when the same test passed in another browser (e.g. forced-colors emulation is Chromium-only).
 */
export function evaluateGate(g, tests, { needE2e = false, e2eRan = false, e2eProblem } = {}) {
  if (needE2e && e2eProblem) return { status: 'FAIL', reason: e2eProblem };
  const ts = tests.filter((t) => t.name.includes(`[${g}]`));
  const fail = ts.filter((t) => t.status === 'FAIL' || t.status === 'FLAKY');
  const badSkip = ts.filter((t) => t.status === 'SKIP' && !ts.some((o) => o.name === t.name && o.status === 'PASS'));
  const counts = { tests: ts.length, pass: ts.filter((t) => t.status === 'PASS').length, fail: fail.length, skip: ts.filter((t) => t.status === 'SKIP').length, node: ts.filter((t) => t.runner === 'node').length, browser: ts.filter((t) => t.runner === 'playwright').length };
  if (needE2e && !e2eRan) return { status: 'NOT_RUN', reason: 'browser tests skipped (--skip-e2e)', ...counts };
  if (!ts.length) return { status: 'FAIL', reason: 'no executed test carries this gate tag', ...counts };
  if (fail.length || badSkip.length) return { status: 'FAIL', failures: [...fail, ...badSkip].map((t) => `${t.project ?? 'node'}: ${t.name}`).slice(0, 20), ...counts };
  const missing = (REQUIRED[g] ?? []).filter((re) => !ts.some((t) => t.status === 'PASS' && re.test(t.name))).map(String);
  if (missing.length) return { status: 'FAIL', reason: `required scenarios without a passing test: ${missing.join(', ')}`, ...counts };
  if (NOT_COVERED[g]) return { status: 'PARTIAL', notCovered: NOT_COVERED[g], ...counts };
  return { status: 'PASS', ...counts };
}

/** Per required scenario: which runners/browsers executed it and with what result (for the evidence, not the verdict). */
export function scenarioMatrix(g, tests) {
  const ts = tests.filter((t) => t.name.includes(`[${g}]`));
  return (REQUIRED[g] ?? []).map((re) => {
    const m = ts.filter((t) => re.test(t.name));
    const by = {};
    for (const t of m) (by[t.project ?? t.runner] ??= []).push(t.status);
    return { scenario: String(re), tests: m.length, results: by };
  });
}

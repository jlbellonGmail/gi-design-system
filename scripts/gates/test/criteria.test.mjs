import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REQUIRED, evaluateGate } from '../criteria.mjs';

// One passing test per required scenario of G06, in the three browsers.
const passingG06 = () => REQUIRED.G06.flatMap((re, i) => ['chromium', 'firefox', 'webkit'].map((project) => ({ name: `[G06] scenario ${i} ${re.source.replace(/\\/g, '')}`, status: 'PASS', runner: 'playwright', project })));

test('gate criteria: every required scenario passing gives PASS; a skip is accepted only when the same test passed elsewhere', () => {
  const ts = passingG06();
  assert.equal(evaluateGate('G06', ts, { needE2e: true, e2eRan: true }).status, 'PASS');
  const forced = ts.filter((t) => /forced colors/.test(t.name));
  forced[1].status = 'SKIP';
  forced[2].status = 'SKIP';
  assert.equal(evaluateGate('G06', ts, { needE2e: true, e2eRan: true }).status, 'PASS');
  forced[0].status = 'SKIP';
  const r = evaluateGate('G06', ts, { needE2e: true, e2eRan: true });
  assert.equal(r.status, 'FAIL', 'a scenario skipped in every browser is never PASS');
});

test('gate criteria: a failure, a flaky result, a missing scenario or a browser problem is FAIL; no browser run is NOT_RUN', () => {
  const fail = passingG06(); fail[4].status = 'FAIL';
  assert.equal(evaluateGate('G06', fail, { needE2e: true, e2eRan: true }).status, 'FAIL');
  const flaky = passingG06(); flaky[4].status = 'FLAKY';
  assert.equal(evaluateGate('G06', flaky, { needE2e: true, e2eRan: true }).status, 'FAIL');
  const missing = passingG06().filter((t) => !/dangerous action/.test(t.name));
  assert.match(evaluateGate('G06', missing, { needE2e: true, e2eRan: true }).reason, /dangerous action/);
  assert.equal(evaluateGate('G06', passingG06(), { needE2e: true, e2eRan: true, e2eProblem: 'browser projects not run: webkit' }).status, 'FAIL');
  assert.equal(evaluateGate('G06', passingG06(), { needE2e: true, e2eRan: false }).status, 'NOT_RUN');
  assert.equal(evaluateGate('G06', [], { needE2e: true, e2eRan: true }).status, 'FAIL');
});

test('gate criteria: a requirement without a test keeps the gate PARTIAL even when every scenario passes', () => {
  const ts = REQUIRED.G09.map((re, i) => ({ name: `[G09] s${i} ${re.source}`, status: 'PASS', runner: 'node' }));
  assert.equal(evaluateGate('G09', ts, { needE2e: true, e2eRan: true }).status, 'PARTIAL');
});

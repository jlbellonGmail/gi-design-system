// Runs the official DTCG 2025.10 test-suite (vendored, W3C 3-clause BSD) against @gi/dtcg.
// Each case becomes one test named "suite:<module>:<id>"; the conformance matrix cites them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { processTokens } from '../src/format.ts';
import { loadResolver, permutations, resolve } from '../src/resolver.ts';

const root = join(import.meta.dirname, '..', '..', '..', 'vendor', 'dtcg-2025.10', 'test-suite');
type Case = { id: string; type: string; input: string; purpose: string };
const manifest = (m: string): Case[] => JSON.parse(readFileSync(join(root, m, 'manifest.json'), 'utf8')).tests;

for (const t of manifest('format')) {
  test(`suite:format:${t.id}`, () => {
    const r = processTokens(readFileSync(join(root, 'format', t.input), 'utf8'));
    assert.equal(r.ok, t.type === 'PositiveEvaluationTest', `${t.purpose}\n${JSON.stringify(r.diagnostics)}`);
  });
}

for (const t of manifest('resolver')) {
  test(`suite:resolver:${t.id}`, async () => {
    const loaded = await loadResolver(readFileSync(join(root, 'resolver', t.input), 'utf8'));
    let ok = loaded.ok;
    // A valid resolver must also resolve every permutation of its contexts.
    if (ok) for (const p of permutations(loaded)) ok &&= resolve(loaded, p).ok;
    assert.equal(ok, t.type === 'PositiveEvaluationTest', `${t.purpose}\n${JSON.stringify(loaded.diagnostics)}`);
  });
}

// Approved GI identity (DESIGN-02, HITL decision in docs/design/DESIGN-02-APROBACION.md): the six primitives are in
// the catalog exactly, reach the semantic roles they were approved for, the derived steps are reproducible, and the
// white-label tenants keep their own brand. Gate tags: [G04] accessibility of roles, [G07] tenant isolation, [G12].
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { APPROVED, expectedFiles, NEUTRAL_ANCHORS } from '../../../scripts/palette/gi-palette.mjs';
import { compiled } from './helpers.ts';

const root = join(import.meta.dirname, '..', '..', '..');
const read = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const ctx = (scheme: string, contrast: string) => `${scheme}/${contrast}/comfortable/latn/standard`;
const decl = async (id: string, c: string, name: string) => (await compiled(id)).declarations.get(c)!.get(name);

test('[G12] the six approved GI primitives are in the catalog exactly, unmodified', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(APPROVED).map(([k, v]) => [k, v.hex])), {
    crimson: '#c8102e', graphite: '#18212b', slate: '#526071', cloud: '#f7f8fa', white: '#ffffff', silver: '#e0e5eb',
  });
  const gi = read('tokens/ref/color.tokens.json').ref.color.gi;
  for (const [key, p] of Object.entries(APPROVED)) assert.equal(gi[key].$value.hex, p.hex, key);
  const neutral = read('tokens/ref/color.tokens.json').ref.color.neutral;
  for (const [step, key] of Object.entries(NEUTRAL_ANCHORS)) assert.equal(neutral[step].$value, `{ref.color.gi.${key}}`, `neutral.${step}`);
  const brand = read('themes/gi/brand.tokens.json');
  assert.equal(brand.ref.color.brand['600'].$value, '{ref.color.gi.crimson}');
  assert.equal(brand.$extensions['org.gi.design'].status, 'approved');
});

test('[G12] the derived steps are reproducible from the primitives (scripts/palette/gi-palette.mjs)', () => {
  for (const [p, content] of Object.entries(expectedFiles())) assert.equal(readFileSync(join(root, p), 'utf8'), content, `${p} differs from the derivation`);
});

test('[G04] each primitive reaches the role it was approved for, in every color context where it applies', async () => {
  for (const scheme of ['light', 'dark']) {
    // Crimson: primary action with white text in light and dark (5.88:1).
    assert.equal(await decl('gi', ctx(scheme, 'standard'), '--gi-sys-color-action-primary-background'), '#c8102e', scheme);
    assert.equal(await decl('gi', ctx(scheme, 'standard'), '--gi-sys-color-action-primary-foreground'), '#ffffff', scheme);
  }
  const L = ctx('light', 'standard');
  assert.equal(await decl('gi', L, '--gi-sys-color-text-primary'), '#18212b'); // Graphite
  assert.equal(await decl('gi', L, '--gi-sys-color-text-secondary'), '#526071'); // Slate
  assert.equal(await decl('gi', L, '--gi-sys-color-surface-canvas'), '#f7f8fa'); // Cloud
  assert.equal(await decl('gi', L, '--gi-sys-color-surface-default'), '#ffffff'); // White
  assert.equal(await decl('gi', L, '--gi-sys-color-border-default'), '#e0e5eb'); // Silver, decorative
  // Dark mode works on Graphite; high contrast uses the derived variants the 7:1 pairs need.
  assert.equal(await decl('gi', ctx('dark', 'standard'), '--gi-sys-color-surface-default'), '#18212b');
  assert.notEqual(await decl('gi', ctx('light', 'high'), '--gi-sys-color-action-primary-background'), '#c8102e');
});

test('[G04] every contrast pair of the gi brand passes in the four color contexts', async () => {
  const r = await compiled('gi');
  const failed = r.contrast.filter((p) => !p.pass).map((p) => `${p.context} ${p.fg} on ${p.bg}: ${p.ratio.toFixed(2)} < ${p.threshold}`);
  assert.deepEqual(failed, []);
  assert.deepEqual([...new Set(r.contrast.map((p) => p.context))].sort(), ['dark/high', 'dark/standard', 'light/high', 'light/standard']);
});

test('[G07] white label: fictitious tenants keep their own primary action; only the shared GI neutrals apply to them', async () => {
  for (const id of ['fixture-teal', 'fixture-sun']) {
    for (const scheme of ['light', 'dark']) assert.notEqual(await decl(id, ctx(scheme, 'standard'), '--gi-sys-color-action-primary-background'), '#c8102e', `${id} ${scheme}`);
    assert.equal(await decl(id, ctx('light', 'standard'), '--gi-sys-color-text-primary'), '#18212b', id);
  }
});

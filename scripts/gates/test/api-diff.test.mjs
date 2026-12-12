// [G09] the API/value diff detects every class of change against a baseline.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cssDeclarations, diff, snapshot } from '../api-diff.mjs';

test('[G09] css parser reads scoped rules and rules inside @media', () => {
  const d = cssDeclarations('/* x */ [data-gi-theme="a"] { --x: 1px; --y: rgb(0 0 0 / 0.5) }\n@media (prefers-reduced-motion: reduce) { [data-gi-theme="a"][data-gi-motion="system"] { --d: 0ms } }');
  assert.deepEqual(d, { '[data-gi-theme="a"]': { '--x': '1px', '--y': 'rgb(0 0 0 / 0.5)' }, '@media (prefers-reduced-motion: reduce) [data-gi-theme="a"][data-gi-motion="system"]': { '--d': '0ms' } });
});

test('[G09] the current build equals itself and every kind of change is reported', async () => {
  const s = await snapshot();
  assert.ok(Object.keys(s.tokens).length > 100 && Object.keys(s.css).length >= 15);
  assert.deepEqual(diff(s, s).breaking, []);
  assert.equal(diff(s, s).valueChanges, 0);
  const c = structuredClone(s);
  const [first] = Object.keys(c.tokens);
  delete c.tokens[first];
  c.tokens['sys.color.new'] = { type: 'color', css: 'var(--gi-sys-color-new)' };
  const file = Object.keys(c.css)[0]; const sel = Object.keys(c.css[file])[0]; const prop = Object.keys(c.css[file][sel])[0];
  c.css[file][sel][prop] = 'changed';
  c.exports['@gi/theme-engine'] = c.exports['@gi/theme-engine'].filter((e) => e !== 'createThemeEngine');
  const d = diff(s, c);
  assert.deepEqual(d.removedTokens, [first]);
  assert.deepEqual(d.addedTokens, ['sys.color.new']);
  assert.equal(d.valueChanges, 1);
  assert.deepEqual(d.removedExports, ['@gi/theme-engine:createThemeEngine']);
  assert.equal(d.breaking.length, 2);
});

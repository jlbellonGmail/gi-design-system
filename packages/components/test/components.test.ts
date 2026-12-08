// Component contract: CSS consumes only public token variables that exist; money helpers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatAmount, parseAmount } from '@gi/components';
import { cssProperty } from '@gi/tokens';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'components.css'), 'utf8');

test('[G02] components reference only existing public variables (sys/comp), never ref', () => {
  const used = new Set([...css.matchAll(/var\((--gi-[a-z0-9-]+)\)/g)].map((m) => m[1]!));
  const published = new Set(Object.values(cssProperty));
  assert.ok(used.size > 40);
  for (const v of used) {
    assert.ok(!v.startsWith('--gi-ref-'), v);
    assert.ok(published.has(v), `${v} is not a published token variable`);
  }
});

test('[G06] money: ARS and USD formatted by Intl for es-AR, with two decimals', () => {
  const nbsp = / /g;
  assert.equal(formatAmount(1234.5, 'ARS').replace(nbsp, ' '), '$ 1.234,50');
  assert.equal(formatAmount(1234.5, 'USD').replace(nbsp, ' '), 'US$ 1.234,50');
  assert.equal(formatAmount(-0.5, 'ARS').replace(nbsp, ' '), '-$ 0,50');
  assert.equal(formatAmount(1234.5, 'USD', 'en-US'), '$1,234.50');
  assert.deepEqual(['1.234,56', '1234,5', '12', '1,234.56', '-3', '1.23,4', ''].map(parseAmount), [1234.56, 1234.5, 12, undefined, undefined, undefined, undefined]);
});

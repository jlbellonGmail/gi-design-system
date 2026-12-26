// Static guarantees: Shell styles use tokens only, and the Countries modules are the verified copy.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkVendor } from '../scripts/vendor-countries.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('[RNF-2] no literal colors: every color comes from a GI token', () => {
  const LITERAL = /#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(|:\s*(white|black|red|blue|green|gray|grey|yellow|orange)\b/i;
  for (const f of ['src/shell.css', 'src/modules/countries.css', 'src/index.html', 'src/main.ts', 'src/brand.ts', 'src/admin.ts', 'src/modules/countries.ts']) {
    const text = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.equal(LITERAL.exec(text)?.[0], undefined, f);
  }
});

test('[RF-15] the Countries modules match their recorded provenance', () => {
  assert.match(checkVendor().commit, /^[0-9a-f]{40}$/);
});

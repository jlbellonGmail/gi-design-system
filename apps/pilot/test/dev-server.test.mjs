// Development server: a malformed %-escape in a static path is a 404, not a 500 (it used to throw URIError).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

let child; let base = '';
const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

before(async () => {
  const port = await freePort();
  child = spawn(process.execPath, [fileURLToPath(new URL('../../../scripts/dev-server.mjs', import.meta.url)), '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', (c) => reject(new Error(`dev server exited ${c}`))); child.stdout.on('data', (d) => { if (String(d).includes('http://')) resolve(); }); });
  base = `http://127.0.0.1:${port}`;
});
after(() => { child?.kill(); });

test('[G07] malformed percent-escapes in static paths answer 404, valid paths still resolve', async () => {
  for (const p of ['/pilot/%', '/pilot/%E0%A4%A', '/themes/%zz', '/engine/%c0%af']) {
    const r = await fetch(`${base}${p}`);
    assert.equal(r.status, 404, p);
    assert.equal(await r.text(), 'not found');
  }
  // Traversal through an encoded separator is still refused.
  assert.equal((await fetch(`${base}/pilot/..%2f..%2fpackage.json`)).status, 404);
  assert.equal((await fetch(`${base}/`, { redirect: 'manual' })).status, 302);
});

// SSR isolation and hydration [G07], performance budgets [G10].
import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
// GI_EVIDENCE_DIR redirects the evidence of a verification run (scripts/gates/isolated.mjs); the versioned
// evidence in acceptance/evidence is written by scripts/gates/run.mjs.
const evidenceDir = process.env.GI_EVIDENCE_DIR ? resolve(process.env.GI_EVIDENCE_DIR) : join(root, 'acceptance/evidence');

test('[G07] concurrent SSR requests for different tenants never cross', async ({ request }) => {
  const tenants = ['gi', 'fixture-teal', 'fixture-sun'];
  const responses = await Promise.all(Array.from({ length: 90 }, async (_, i) => {
    const tenant = tenants[i % 3]!;
    const res = await request.get(`/ssr?tenant=${tenant}&delay=${Math.floor(Math.random() * 40)}${i % 2 ? '&scheme=dark' : ''}`);
    return { tenant, dark: i % 2 === 1, status: res.status(), body: await res.text(), cache: res.headers()['cache-control'] };
  }));
  for (const r of responses) {
    expect(r.status).toBe(200);
    expect(r.cache).toContain('private');
    expect(r.body).toContain(`data-gi-theme="${r.tenant}"`);
    expect(r.body).toContain(`data-gi-scheme="${r.dark ? 'dark' : 'light'}"`);
    for (const other of tenants.filter((t) => t !== r.tenant)) expect(r.body).not.toContain(`/themes/${other}/`);
  }
});

test('[G07] SSR paints the tenant theme before JavaScript and hydrates to the same context', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
  await page.goto('/ssr?tenant=fixture-teal&scheme=dark');
  await page.waitForFunction(() => (window as any).hydrated);
  const r = await page.evaluate(() => ({ first: (window as any).firstPaintTheme, ...(window as any).hydrated }));
  const m = JSON.parse(readFileSync(join(root, 'packages/tokens/dist/themes/fixture-teal/r1/manifest.json'), 'utf8'));
  const oracle = JSON.parse(readFileSync(join(root, 'packages/tokens/dist/themes/fixture-teal/r1', m.artifacts['tokens/dark/standard'].path), 'utf8'));
  expect(r.first).toBe(oracle['sys.color.surface.default'].$value.hex);
  expect(r.context).toEqual(r.snapshot);
  expect(r.surface).toBe(r.first);
  expect(errors).toEqual([]);
});

test('[G10] budgets: engine ≤ 8 KiB gzip, token CSS per context ≤ 20 KiB gzip, preloaded switch p95 ≤ 50 ms on 1,000 nodes', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'measured once on the reference browser; other engines run the functional suite');
  const size = JSON.parse(readFileSync(join(root, 'packages/theme-engine/dist/browser/size.json'), 'utf8'));
  const css: Record<string, number> = {};
  for (const t of ['gi', 'fixture-teal', 'fixture-sun']) {
    const m = JSON.parse(readFileSync(join(root, `packages/tokens/dist/themes/${t}/r1/manifest.json`), 'utf8'));
    for (const s of ['light', 'dark']) for (const c of ['standard', 'high']) {
      const bytes = ['base', `color/${s}/${c}`].map((k) => readFileSync(join(root, `packages/tokens/dist/themes/${t}/r1`, m.artifacts[k].path))).reduce((a, b) => Buffer.concat([a, b]));
      css[`${t} ${s}/${c}`] = gzipSync(bytes, { level: 9 }).length;
    }
  }
  await page.goto('/e2e/engine.html');
  await page.waitForFunction(() => (window as any).giReady === true);
  const perf = await page.evaluate(async () => {
    const big = document.getElementById('big')!;
    big.className = 'scope';
    for (let i = 0; i < 1000; i++) { const d = document.createElement('div'); d.className = 'sample'; d.textContent = `fila ${i}`; big.append(d); }
    const engine = (window as any).gi.make('big', ['gi']);
    await engine.load(await (window as any).gi.manifest('gi'));
    await engine.preload();
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
    const js: number[] = [], total: number[] = [];
    const ctxs = [['dark', 'standard'], ['light', 'high'], ['dark', 'high'], ['light', 'standard']];
    for (let i = 0; i < 60; i++) {
      const [scheme, contrast] = ctxs[i % 4]!;
      await frame();
      const t0 = performance.now();
      await engine.setContext({ ...engine.getContext(), scheme, contrast });
      const t1 = performance.now();
      getComputedStyle(big.lastElementChild!).backgroundColor; // style recalc
      await frame();
      total.push(performance.now() - t0);
      js.push(t1 - t0);
    }
    const p95 = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1]!;
    return { nodes: big.querySelectorAll('*').length, iterations: 60, jsP95: p95(js), frameP95: p95(total), frameMedian: total.slice().sort((a, b) => a - b)[30], cores: navigator.hardwareConcurrency, ua: navigator.userAgent };
  });
  const evidence = {
    gate: 'G10',
    environment: { browser: `${browserName} ${page.context().browser()!.version()}`, userAgent: perf.ua, logicalCores: perf.cores, platform: process.platform, node: process.version },
    engine: size,
    tokenCssGzipBytes: css,
    switch: { nodes: perf.nodes, iterations: perf.iterations, jsP95Ms: perf.jsP95, nextFrameP95Ms: perf.frameP95, nextFrameMedianMs: perf.frameMedian, budgetP95Ms: 50, note: 'desde setContext hasta el siguiente frame con artefactos precargados; JS = resolución de setContext' },
  };
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, 'g10-performance.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  expect(size.gzipBytes).toBeLessThanOrEqual(8192);
  for (const [k, v] of Object.entries(css)) expect(v, k).toBeLessThanOrEqual(20 * 1024);
  expect(perf.nodes).toBeGreaterThanOrEqual(1000);
  expect(perf.frameP95).toBeLessThanOrEqual(50);
});

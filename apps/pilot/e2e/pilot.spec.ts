// Pilot consumer (E4) in real browsers. Gate tags: [G06] interface/accessibility, [G07] isolation, [G09] installed
// package, [G12] publication and rollback. axe-core is a check, not an accessibility certification.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Preview and publish compile all 64 context permutations on the dev server, which serializes them (one process for
// every browser under test); what follows a compile (history, active manifest, live load) waits behind it too.
const COMPILE = { timeout: 30_000 };
const open = async (page: Page, query = '') => {
  await page.goto(`/pilot/index.html${query}`);
  await page.waitForFunction(() => (window as any).giPilot?.ready === true);
};
const axe = async (page: Page) => {
  // Evaluate the steady state: a 150 ms color transition right after a scope is themed is not a contrast failure.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), undefined, { polling: 100 });
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
};
const select = async (page: Page, id: string, value: string) => {
  await page.selectOption(`#${id}`, value);
  // The chosen value must reach the scope; a timeout fails the test. The property is correctness, not latency (G10
  // measures that): 15 s absorbs load spikes on a shared workstation (1.9 s seen in 180 local switches).
  // waitForFunction, not expect().toHaveAttribute: the latter's polling crashed the Firefox content process on
  // Windows while adoptedStyleSheets were swapped.
  await page.waitForFunction(([k, v]) => document.getElementById('app')!.getAttribute(`data-gi-${k}`) === v, [id, value] as const, { timeout: 15_000 }).catch(async (e) => {
    // Still a failure; the message says where the engine stood (diagnosis of stalls seen only on local Windows runs).
    const state = await page.evaluate(() => ({ context: (window as any).giPilot?.engine.getContext(), status: document.getElementById('status')?.textContent, attrs: [...document.getElementById('app')!.attributes].map((a) => `${a.name}=${a.value}`).join(' ') })).catch((x) => String(x));
    throw new Error(`${id}=${value} not applied: ${JSON.stringify(state)}
${e.message}`);
  });
};

test.describe('pilot consumer', () => {
  // Clean storage once per test (not on reloads, which must see the persisted preferences).
  test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!sessionStorage.getItem('gi-e2e')) { localStorage.clear(); sessionStorage.setItem('gi-e2e', '1'); } }); });

  test('[G09] runs on the installed packages (npm pack), not workspace links', async ({ page, request }) => {
    const info = await (await request.get('/pilot/build-info.json')).json();
    expect(info.installed).toEqual({ '@gi/tokens': '0.1.0', '@gi/theme-engine': '0.1.0', '@gi/components': '0.1.0' });
    await open(page);
    await expect(page.locator('#app')).toHaveAttribute('data-gi-theme', 'gi');
    // The GI brand is the approved identity: no provisional notice. Fictitious brands keep theirs.
    await expect(page.locator('#notice')).toBeHidden();
    await page.selectOption('#tenant', 'fixture-teal');
    await expect(page.locator('#notice')).toContainText('ficticia');
  });

  for (const tenant of ['gi', 'fixture-teal', 'fixture-sun']) {
    test(`[G06] axe WCAG 2.2 AA: zero violations in the four color contexts (${tenant})`, async ({ page }) => {
      test.setTimeout(120_000); // five full axe analyses
      // Contrast is sampled in the settled state: with reduced motion there are no color transitions to catch midway
      // (WebKit on Linux once reported a mid-transition #submit). Colors do not depend on the motion axis.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, `?tenant=${tenant}`);
      const found: string[] = [];
      for (const scheme of ['light', 'dark']) for (const contrast of ['standard', 'high']) {
        await select(page, 'scheme', scheme);
        await select(page, 'contrast', contrast);
        await expect(page.locator('#app')).toHaveAttribute('data-gi-scheme', scheme);
        await expect(page.locator('#app')).toHaveAttribute('data-gi-contrast', contrast);
        found.push(...(await axe(page)).map((v) => `${scheme}/${contrast} ${v}`));
      }
      // The dialog open, with its backdrop, in the default context.
      await select(page, 'scheme', 'light'); await select(page, 'contrast', 'standard');
      await page.fill('#amount', '1.234,56');
      await page.click('#submit');
      await expect(page.locator('#confirm')).toBeVisible();
      found.push(...(await axe(page)).map((v) => `dialog ${v}`));
      expect(found).toEqual([]);
    });
  }

  test('[G06] keyboard: visible focus, field error linked to the input, dialog traps and returns focus', async ({ page, browserName }) => {
    await open(page);
    // Every focusable control shows a non-transparent outline when focused by keyboard.
    const stops: string[] = [];
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      const s = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const cs = getComputedStyle(el);
        return { id: el.id || el.textContent?.trim().slice(0, 20) || el.tagName, outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 };
      });
      stops.push(s.id);
      expect(s.outline, `focus not visible on ${s.id}`).toBe(true);
    }
    expect(stops).toContain('amount');

    await page.focus('#amount');
    await page.keyboard.press('Enter');
    await expect(page.locator('#amount')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#amount')).toBeFocused();
    expect(await page.getAttribute('#amount', 'aria-describedby')).toContain('amount-error');
    await expect(page.locator('#amount-error')).toHaveText('Ingresá un importe.');
    await page.fill('#amount', '12,345');
    await page.locator('#amount').blur();
    await expect(page.locator('#amount-error')).toContainText('no es válido');

    await page.fill('#amount', '1.234,5');
    await page.focus('#submit');
    await page.keyboard.press('Enter');
    const dialog = page.locator('#confirm');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#confirm-body')).toContainText('$ 1.234,50'.replace(' ', ' '));
    await expect(dialog.locator('button[value="confirm"]')).toBeFocused();
    // Focus never reaches page content behind the modal. In the native modal dialog Tab may leave to the browser UI,
    // which the page sees as document.body; an element outside the dialog is a failure.
    let insideDialog = 0;
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      const where = await page.evaluate(() => (document.activeElement?.closest('#confirm') ? 'dialog' : document.activeElement === document.body ? 'browser' : `outside:${document.activeElement?.id || document.activeElement?.tagName}`));
      expect(where.startsWith('outside')).toBe(false);
      if (where === 'dialog') insideDialog++;
    }
    expect(insideDialog).toBeGreaterThanOrEqual(3);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#submit')).toBeFocused();
    await expect(page.locator('#status')).toHaveText('Operación cancelada.');
  });

  test('[G06] ARS/USD table: Intl es-AR formatting, tabular figures, end-aligned, status not by color alone', async ({ page }) => {
    await open(page);
    const cells = await page.$$eval('#movements tbody tr', (rows) => rows.map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent!.replace(/ /g, ' ').trim())));
    expect(cells[0]).toEqual(['Acreditado', '$ 1.250.000,50', 'US$ 1.180,25']);
    await expect(page.locator('#total-ars')).toHaveText('$ 1.820.554,93');
    const style = await page.$eval('#movements tbody td.gi-num', (c) => { const s = getComputedStyle(c); return [s.textAlign, s.fontVariantNumeric]; });
    expect(['end', 'right']).toContain(style[0]);
    expect(style[1]).toContain('tabular-nums');
    expect(await page.$$eval('.gi-badge svg[aria-hidden="true"]', (n) => n.length)).toBe(4);
  });

  test('[G06] approved typography and icons: Inter for controls and data, Geist for reading, both loaded; Lucide icons', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      await document.fonts.ready;
      const fam = (sel: string) => getComputedStyle(document.querySelector(sel)!).fontFamily;
      return {
        button: fam('#submit'), label: fam('.gi-field__label'), input: fam('.gi-input'), cell: fam('td.gi-num'),
        reading: fam('#script-sample'),
        // Loaded, not only declared (a missing font file would fall back silently).
        loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')),
        icons: [...document.querySelectorAll('#app svg.lucide')].length,
        iconsHidden: [...document.querySelectorAll('#app svg.lucide')].every((s) => s.getAttribute('aria-hidden') === 'true'),
      };
    });
    for (const k of ['button', 'label', 'input', 'cell'] as const) expect(r[k], k).toMatch(/^"?Inter Variable"?/);
    expect(r.reading).toMatch(/^"?Geist/);
    expect(r.loaded).toEqual(expect.arrayContaining(['Inter Variable', 'Geist Variable']));
    expect(r.icons).toBeGreaterThan(0);
    expect(r.iconsHidden).toBe(true); // decorative: the text next to them carries the meaning
  });

  test('[G06] RTL and scripts: Arabic sets dir=rtl, Noto Sans Arabic, mirrored layout; Japanese uses Noto Sans JP', async ({ page }) => {
    await open(page);
    await page.selectOption('#locale', 'ar');
    await expect(page.locator('#app')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-script', 'arab');
    const ar = await page.$eval('#script-sample', (e) => getComputedStyle(e).fontFamily);
    expect(ar).toContain('Noto Sans Arabic');
    const [label, input] = await Promise.all(['.gi-field__label', '#amount'].map((s) => page.$eval(s, (e) => e.getBoundingClientRect().right)));
    expect(Math.abs(label! - input!)).toBeLessThan(2); // both start at the inline-start (right) edge
    await page.waitForFunction(() => document.fonts.check('16px "Noto Sans Arabic"', 'نص'));
    expect(await axe(page)).toEqual([]);
    await page.selectOption('#locale', 'ja');
    await expect(page.locator('#app')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-script', 'jpan');
    expect(await page.$eval('#script-sample', (e) => getComputedStyle(e).fontFamily)).toContain('Noto Sans JP');
  });

  test('[G06] zoom/reflow: 320 CSS px wide (400% of 1280) without horizontal page scroll; text spacing override', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // WCAG 1.4.12 text spacing: content stays inside its containers.
    await page.addStyleTag({ url: '/e2e/text-spacing.css' }); // a file: the CSP forbids inline styles
    const clipped = await page.$$eval('.gi-button', (bs) => bs.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent));
    expect(clipped).toEqual([]);
  });

  test('[G06] motion: an OS reduced-motion request always wins; otherwise the user choice applies', async ({ page }) => {
    const dur = () => page.$eval('#submit', (b) => getComputedStyle(b).transitionDuration);
    const zero = async () => (await dur()).split(',').every((d) => parseFloat(d) === 0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await expect(page.locator('#app')).toHaveAttribute('data-gi-motion', 'reduced');
    expect(await zero()).toBe(true);
    await page.selectOption('#motion', 'standard');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-motion', 'reduced');
    expect(await zero()).toBe(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('#app')).toHaveAttribute('data-gi-motion', 'standard');
    expect(await zero()).toBe(false);
    await page.selectOption('#motion', 'reduced');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-motion', 'reduced');
    expect(await zero()).toBe(true);
  });

  test('[G06] forced colors: system colors are used and focus stays visible', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'forced-colors emulation is only available in Chromium');
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    await page.focus('#submit');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const s = await page.$eval('#submit', (b) => { const c = getComputedStyle(b); return { outline: c.outlineStyle, width: parseFloat(c.outlineWidth), border: parseFloat(c.borderTopWidth) }; });
    expect(s.outline).not.toBe('none');
    expect(s.width).toBeGreaterThanOrEqual(2);
    expect(s.border).toBeGreaterThanOrEqual(1);
    expect(await axe(page)).toEqual([]);
  });

  test('[G07] two brands at once: independent scopes, no variable leaks between them', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // no color transitions while sampling
    await open(page);
    const bg = (sel: string) => page.$eval(`${sel} .gi-button:not(.gi-button--secondary)`, (b) => getComputedStyle(b).backgroundColor);
    await expect(page.locator('#compare-b')).toHaveAttribute('data-gi-theme', 'fixture-teal');
    const [a, b] = [await bg('#compare-a'), await bg('#compare-b')];
    expect(a).not.toBe(b);
    // Switching the page brand does not touch the embedded scopes.
    await page.selectOption('#tenant', 'fixture-sun');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-theme', 'fixture-sun');
    expect([await bg('#compare-a'), await bg('#compare-b')]).toEqual([a, b]);
  });

  test('[G05] preferences persist per tenant and survive reload', async ({ page }) => {
    await open(page);
    await select(page, 'scheme', 'dark');
    await select(page, 'density', 'compact');
    await page.reload();
    await page.waitForFunction(() => (window as any).giPilot?.ready === true);
    await expect(page.locator('#app')).toHaveAttribute('data-gi-scheme', 'dark');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-density', 'compact');
    await page.selectOption('#tenant', 'fixture-teal');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-theme', 'fixture-teal');
    await expect(page.locator('#app')).toHaveAttribute('data-gi-density', 'comfortable');
  });
});

test.describe('branding admin (dev backend: PGlite + RLS, simulated session)', () => {
  const unique = (browserName: string) => `fixture-e2e-${browserName}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const openAdmin = async (page: Page, tenant: string) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }); // no color transitions while sampling
    await page.goto(`/pilot/branding.html?tenant=${tenant}`);
    await page.waitForFunction(() => (window as any).giAdmin?.ready === true);
    await expect(page.locator('#result')).toContainText(tenant);
  };

  test('[G12] draft → preview → publish → second revision → rollback, accessible at each step', async ({ page, browserName }) => {
    test.setTimeout(120_000); // five compilations on the dev server plus an axe analysis at each step
    const tenant = unique(browserName);
    await openAdmin(page, tenant);
    expect(await axe(page)).toEqual([]);
    await page.fill('#seed', '#0d7a72');
    await page.click('#spec button[type="submit"]');
    await expect(page.locator('#result')).toContainText('Vista previa válida', COMPILE);
    await expect(page.locator('#preview')).toHaveAttribute('data-gi-theme', tenant);
    await expect(page.locator('#history')).toContainText('Sin revisiones');
    await page.click('#publish');
    await expect(page.locator('#result')).toHaveText('Publicada la revisión 1.', COMPILE);
    await expect(page.locator('#live')).toHaveAttribute('data-gi-theme', tenant, COMPILE);
    const r1 = await page.$eval('#live .gi-button', (b) => getComputedStyle(b).backgroundColor);

    await page.fill('#seed', '#6b46c1');
    await page.click('#spec button[type="submit"]');
    await expect(page.locator('#result')).toContainText('Vista previa válida', COMPILE);
    await page.click('#publish');
    await expect(page.locator('#result')).toHaveText('Publicada la revisión 2.', COMPILE);
    await expect(page.locator('#live-label')).toContainText('Revisión 2', COMPILE);
    const r2 = await page.$eval('#live .gi-button', (b) => getComputedStyle(b).backgroundColor);
    expect(r2).not.toBe(r1);
    expect(await axe(page)).toEqual([]);

    await page.click('[data-rollback="1"]');
    await expect(page.locator('#live-label')).toContainText('Revisión 1', COMPILE);
    await expect.poll(() => page.$eval('#live .gi-button', (b) => getComputedStyle(b).backgroundColor)).toBe(r1);
  });

  test('[G04][G12] a brand that fails contrast cannot be published and the errors are announced', async ({ page, browserName }) => {
    await openAdmin(page, unique(browserName));
    await page.fill('#seed', '#ffd54d');
    await page.selectOption('#on-primary', '300:light'); // white text on a light yellow: must be rejected
    await page.click('#spec button[type="submit"]');
    await expect(page.locator('#result')).toContainText('No se puede publicar', COMPILE);
    await expect(page.locator('#result')).toContainText('CONTRAST_FAILED');
    await expect(page.locator('#publish')).toBeDisabled();
    await expect(page.locator('#result')).toHaveAttribute('role', 'status');
  });

  test('[G07] tenant B cannot read or activate tenant A through the API; viewers cannot publish', async ({ page, browserName, request }) => {
    const a = unique(browserName);
    await openAdmin(page, a);
    await page.click('#spec button[type="submit"]');
    await expect(page.locator('#publish')).toBeEnabled(COMPILE);
    await page.click('#publish');
    await expect(page.locator('#result')).toHaveText('Publicada la revisión 1.', COMPILE);
    const manifest = await (await page.request.get(`/api/themes/${a}/active`)).json();
    const css = Object.values<any>(manifest.artifacts)[0].path;

    const b = `${a}-b`;
    const s = await request.post('/api/branding/session', { data: { tenantId: b, role: 'admin' } });
    expect(s.ok()).toBe(true);
    expect((await request.get(`/api/themes/${a}/active`)).status()).toBe(403);
    expect((await request.get(`/api/themes/${a}/r1/${css}`)).status()).toBe(403);
    expect((await request.post('/api/branding/rollback', { data: { toRevision: 1, expectedActive: null } })).status()).toBe(404);
    expect((await request.get('/api/branding/history')).ok()).toBe(true);
    expect((await (await request.get('/api/branding/history')).json()).revisions).toEqual([]);

    await request.post('/api/branding/session', { data: { tenantId: a, role: 'viewer' } });
    expect((await request.get(`/api/themes/${a}/active`)).ok()).toBe(true);
    const spec = { schemaVersion: 1, tenantId: a, revision: 1, baseTokenVersion: '0.1.0', brand: { seedSrgb: '#123456', radiusPreset: 'subtle', fontPreset: 'gi' } };
    expect((await request.post('/api/branding/drafts', { data: { spec } })).status()).toBe(403);
    expect((await request.post('/api/branding/session', { data: { tenantId: 'acme-real', role: 'admin' } })).status()).toBe(400);
  });
});

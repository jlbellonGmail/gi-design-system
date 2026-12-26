// GI Shell in real browsers, with example users, tenants and reference data (fixtures).
import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';

// Same margins as the other browser suites (no retries).
const expect = baseExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 90_000 });
test.use({ baseURL: 'http://127.0.0.1:4175', locale: 'es-AR', colorScheme: 'light' });

// The password the Playwright web server gives its fictitious users; it opens nothing else.
const PASSWORD = 'e2e-fixture-only';
const rows = (page: Page) => page.locator('#c-body tr');
const theme = (page: Page) => page.locator('#app');

async function signIn(page: Page, path = '/', email = 'admin@gi.example') {
  await page.goto(path);
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.locator('#sign-out')).toBeVisible();
}
/** Chooses an organization and confirms it. */
async function switchTo(page: Page, tenantId: string, label = 'Organización') {
  await page.getByLabel(label).selectOption(tenantId);
  await page.locator('#tenant-field button').click();
}
async function openPrefs(page: Page) { if (!(await page.locator('#prefs-form').isVisible())) await page.locator('#prefs summary').click(); }
async function prefer(page: Page, id: string, value: string) { await openPrefs(page); await page.locator(`#pref-${id}`).selectOption(value); }

test('sign in, home with shortcuts, tenant brand and sign out', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Correo').fill('admin@gi.example');
  await page.getByLabel('Contraseña').fill('wrong');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo iniciar sesión');
  await signIn(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
  await expect(page.locator('#brand-status')).toContainText('revisión publicada 1');
  await expect(page.locator('#examples')).toContainText('de ejemplo');
  // The session is a cookie the page cannot read, and nothing about it is stored.
  expect(await page.evaluate(() => document.cookie)).toBe('');
  expect(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).not.toContain('@');
  await page.getByRole('link', { name: 'Todos los países' }).click();
  await expect(rows(page)).toHaveCount(7);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'gi');
  await expect(rows(page)).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

test('a protected route opened directly asks to sign in and then returns to it', async ({ page }) => {
  await page.goto('/m/countries?status=all');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.locator('#c-table')).toHaveCount(0);
  expect((await page.request.get('/api/modules/countries/v1/countries')).status()).toBe(401);
  await signIn(page, '/m/countries?status=all');
  await expect(page).toHaveURL(/\/m\/countries\?status=all$/);
  await expect(rows(page)).toHaveCount(7);
});

test('Countries: search, filters, read only, language kept after reload', async ({ page }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  await page.getByLabel('Buscar').fill('peru');
  await expect(rows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/q=peru/);
  await page.getByLabel('Buscar').fill('');
  await page.getByLabel('Región', { exact: true }).selectOption({ label: 'Europa' });
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(rows(page)).toHaveCount(6);
  await expect(page.locator('#view').getByRole('button')).toHaveText(['Limpiar filtros']);
  await prefer(page, 'locale', 'en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1, name: 'Countries' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Federative Republic of Brazil' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Countries' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('changing tenant leaves nothing of the previous one and applies the new brand', async ({ page }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  const oldContext = (await (await page.request.get('/api/shell/context')).json()).contextId;
  const teal = await page.locator('#c-retry').evaluate((e) => getComputedStyle(e).backgroundColor);
  // Hold the change on the wire: the page must already be empty of the previous tenant.
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/api/shell/tenant', async (route) => { await held; await route.continue(); });
  await switchTo(page, 'fixture-sun');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#brand-name')).toHaveText('GI');
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'gi');
  release();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-sun');
  await expect(page.locator('#brand-name')).toHaveText('Sun (ejemplo)');
  await expect(rows(page)).toHaveCount(6);
  expect(await page.locator('#c-retry').evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(teal);
  const stale = await page.request.get('/api/modules/countries/v1/countries', { headers: { 'x-gi-context': oldContext } });
  expect(stale.status()).toBe(409);
  expect((await page.request.get('/api/shell/themes/fixture-teal/active')).status()).toBe(403);
});

test('a tenant without modules: no navigation to them, direct route refused', async ({ page }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  await switchTo(page, 'fixture-empty');
  await expect(page.getByRole('heading', { name: 'Módulo no disponible' })).toBeVisible();
  await expect(page.locator('#c-table')).toHaveCount(0);
  await expect(page.getByRole('navigation').getByRole('link')).toHaveText(['Inicio']);
  await expect(page.locator('#brand-status')).toContainText('no tiene una marca publicada');
  await page.getByRole('navigation').getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('heading', { name: 'No hay módulos disponibles' })).toBeVisible();
  await page.goto('/nothing/here');
  await expect(page.getByRole('heading', { name: 'Página no encontrada' })).toBeVisible();
});

test('an ended session clears the data and says it expired; another tab follows a sign-out', async ({ page, context }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  await context.clearCookies();
  await page.getByLabel('Estado').selectOption('all');
  await expect(page.getByRole('alert')).toContainText('Tu sesión venció');
  await expect(page.locator('#c-table')).toHaveCount(0);
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'gi');

  await signIn(page, '/m/countries');
  const other = await context.newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

test('a module still loading neither delays the tenant brand nor overrides a newer one', async ({ page }) => {
  await signIn(page);
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/assets/countries-*.js', async (route) => { await held; await route.continue(); });
  await page.getByRole('navigation').getByRole('link', { name: 'Países' }).click();
  await expect(page.locator('#view')).toContainText('Cargando');
  // Two changes while the module code is on the wire: each brand applies without waiting for it.
  await switchTo(page, 'fixture-sun');
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-sun');
  await switchTo(page, 'fixture-teal');
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
  release();
  await expect(rows(page)).toHaveCount(6);
  // What must not happen has no event to wait for: give a late brand change the time to show.
  await page.waitForTimeout(1500);
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
});

test('failing services: the Shell stays usable and shows no partial data', async ({ page }) => {
  await signIn(page);
  // Reference down.
  await page.route('**/api/modules/countries/**', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{}' }));
  await page.getByRole('navigation').getByRole('link', { name: 'Países' }).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo consultar el catálogo');
  await expect(rows(page)).toHaveCount(0);
  await page.unroute('**/api/modules/countries/**');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(rows(page)).toHaveCount(6);
  // Theme service down: GI theme, and it says so.
  await page.route('**/api/shell/themes/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await switchTo(page, 'fixture-sun');
  await expect(page.locator('#brand-status')).toContainText('No se pudo cargar la marca');
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'gi');
  await expect(rows(page)).toHaveCount(6);
});

test('a module that cannot load does not stop the Shell', async ({ page }) => {
  await page.route('**/assets/countries-*.js', (r) => r.abort());
  await signIn(page, '/m/countries');
  await expect(page.getByRole('heading', { name: 'No se pudo cargar el módulo' })).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

test('the session check failing shows an error with retry, without data', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/shell/context', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'El portal no responde' })).toBeVisible();
  await page.unroute('**/api/shell/context');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
});

test('keyboard: skip link, visible focus, navigation and preferences', async ({ page, browserName }) => {
  await signIn(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
  // WebKit tabs through links only with Alt, as Safari does.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const skip = page.getByRole('link', { name: 'Saltar al contenido' });
  // Playwright's WebKit on Windows never tabs to links (also on a plain HTML page): there the link is focused by
  // script after a key press; every other engine and platform must reach it with the key.
  const noLinkTabbing = browserName === 'webkit' && process.platform === 'win32';
  if (noLinkTabbing) test.info().annotations.push({ type: 'note', description: 'WebKit on Windows: links focused by script, not by Tab' });
  await page.keyboard.press(tab);
  if (noLinkTabbing) await skip.focus();
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  expect(await skip.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none');
  await page.getByRole('navigation').getByRole('link', { name: 'Países' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Países' })).toBeFocused();
  await page.locator('#prefs summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#prefs-form')).toBeVisible();
  await page.keyboard.press(tab);
  await page.keyboard.press('Escape');
  await expect(page.locator('#prefs-form')).toBeHidden();
  await expect(page.locator('#prefs summary')).toBeFocused();
});

for (const scheme of ['light', 'dark'] as const) {
  for (const contrast of ['standard', 'high'] as const) {
    test(`accessibility WCAG 2.2 AA: ${scheme}, ${contrast} contrast`, async ({ page }) => {
      const scan = async () => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
      // Colors must be final when they are measured.
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
      await page.goto('/');
      await prefer(page, 'scheme', scheme);
      await prefer(page, 'contrast', contrast);
      await page.locator('#prefs summary').click();
      await expect(theme(page)).toHaveAttribute('data-gi-scheme', scheme);
      await expect(theme(page)).toHaveAttribute('data-gi-contrast', contrast);
      expect(await scan(), 'login').toEqual([]);
      await signIn(page);
      await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
      expect(await scan(), 'home').toEqual([]);
      await page.getByRole('navigation').getByRole('link', { name: 'Países' }).click();
      await expect(rows(page)).toHaveCount(6);
      expect(await scan(), 'countries').toEqual([]);
      await openPrefs(page);
      expect(await scan(), 'preferences').toEqual([]);
    });
  }
}

test('small screen: reflow at 320 px without horizontal page scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  expect(await overflow(), 'login').toBeLessThanOrEqual(0);
  await signIn(page);
  expect(await overflow(), 'home').toBeLessThanOrEqual(0);
  await page.getByRole('navigation').getByRole('link', { name: 'Países' }).click();
  await expect(rows(page)).toHaveCount(6);
  expect(await overflow(), 'countries').toBeLessThanOrEqual(0);
  await openPrefs(page);
  const box = (await page.locator('#prefs-form').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
});

test('activating the skip link moves the focus without remounting the view', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Correo').fill('typed@gi.example');
  await page.locator('.shell__skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page.getByLabel('Correo')).toHaveValue('typed@gi.example');
  await expect(page).toHaveURL(/\/$/);
});

test('a preference changed while the tenant brand loads keeps the tenant brand', async ({ page }) => {
  await signIn(page);
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  let asked = 0;
  await page.route('**/api/shell/themes/fixture-sun/**/*.css', async (route) => { asked++; await held; await route.continue(); });
  await switchTo(page, 'fixture-sun');
  await expect.poll(() => asked).toBeGreaterThan(0);
  await prefer(page, 'scheme', 'dark');
  release();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-sun');
  await expect(theme(page)).toHaveAttribute('data-gi-scheme', 'dark');
  await expect(page.locator('#brand-status')).toContainText('revisión publicada');
});

const recheck = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });

test('access revoked on the server removes the data at the next check', async ({ page }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  const context = await (await page.request.get('/api/shell/context')).json();
  await page.route('**/api/shell/context', (r) => r.fulfill({ json: { ...context, modules: [] } }));
  await recheck(page);
  await expect(page.getByRole('heading', { name: 'Módulo no disponible' })).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await page.unroute('**/api/shell/context');
  await page.route('**/api/shell/context', (r) => r.fulfill({ status: 403, json: {} }));
  await recheck(page);
  await expect(page.getByRole('heading', { name: 'Sin organización' })).toBeVisible();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'gi');
  // Changing the language keeps this state: the sign-in form belongs only to a signed-out page.
  await prefer(page, 'locale', 'en');
  await expect(page.locator('#view').getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveCount(0);
  // A sign-out the server does not confirm leaves something to act on.
  await page.route('**/api/shell/logout', (r) => r.fulfill({ status: 502, json: {} }));
  await page.locator('#view').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#view').getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('the tenant brand is gone before the server confirms the sign-out', async ({ page }) => {
  await signIn(page);
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/api/shell/logout', async (route) => { await held; await route.continue(); });
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'gi');
  release();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

test('a double submit of the sign-in form sends one attempt', async ({ page }) => {
  await page.goto('/');
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  let sent = 0;
  await page.route('**/api/shell/login', async (route) => { sent++; await held; await route.continue(); });
  await page.getByLabel('Correo').fill('admin@gi.example');
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByLabel('Contraseña').press('Enter');
  await page.getByLabel('Contraseña').press('Enter');
  await expect.poll(() => sent).toBe(1);
  release();
  await expect(page.locator('#sign-out')).toBeVisible();
  expect(sent).toBe(1);
});

test('a sign-out the server does not confirm keeps the session, the focus and the retry', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/shell/logout', (r) => r.fulfill({ status: 502, json: {} }));
  const out = page.getByRole('button', { name: 'Cerrar sesión' });
  await out.click();
  await expect(page.locator('#brand-status')).toContainText('No se pudo cerrar');
  await expect(out).toBeFocused();
  await page.unroute('**/api/shell/logout');
  await out.press('Enter');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

test('the tenant logo follows the scheme and leaves with its tenant and its session', async ({ page }) => {
  await signIn(page);
  const logo = page.locator('#brand-logo');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('alt', 'Logo de Teal (ejemplo)');
  const loaded = () => logo.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0);
  await expect.poll(loaded).toBe(true);
  const light = await logo.getAttribute('src');
  await prefer(page, 'scheme', 'dark');
  await expect(logo).not.toHaveAttribute('src', light!);
  await expect.poll(loaded).toBe(true);
  await prefer(page, 'scheme', 'light');
  await expect(logo).toHaveAttribute('src', light!);
  await switchTo(page, 'fixture-sun');
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-sun');
  await expect(logo).toBeHidden();
  await switchTo(page, 'fixture-teal');
  await expect(logo).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(logo).toBeHidden();
  expect(await logo.getAttribute('src')).toBeNull();
});

test('accessibility preferences apply and survive a reload', async ({ page }) => {
  await signIn(page);
  for (const [id, value] of [['scheme', 'dark'], ['contrast', 'high'], ['motion', 'reduced'], ['density', 'compact']] as const) await prefer(page, id, value);
  const applied = async () => {
    for (const [axis, value] of [['scheme', 'dark'], ['contrast', 'high'], ['motion', 'reduced'], ['density', 'compact']] as const) await expect(theme(page)).toHaveAttribute(`data-gi-${axis}`, value);
  };
  await applied();
  await page.reload();
  await expect(page.locator('#sign-out')).toBeVisible();
  await applied();
});

for (const [what, path, control] of [
  ['a tenant change', '**/api/shell/tenant', 'tenant'],
  ['a sign-out', '**/api/shell/logout', 'sign-out'],
] as const) {
  test(`a message from another tab cannot repaint the session during ${what}`, async ({ page }) => {
    await signIn(page, '/m/countries');
    await expect(rows(page)).toHaveCount(6);
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route(path, async (route) => { await held; await route.continue(); });
    if (control === 'tenant') await switchTo(page, 'fixture-sun');
    else await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(rows(page)).toHaveCount(0);
    await page.evaluate(() => new BroadcastChannel('gi-shell').postMessage('changed'));
    // What must not happen has no event to wait for: give a repaint the time to show.
    await page.waitForTimeout(1500);
    await expect(rows(page)).toHaveCount(0);
    await expect(page.locator('#brand-name')).toHaveText('GI');
    release();
    if (control === 'tenant') await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-sun');
    else await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  });
}

test('choosing an organization does nothing until it is confirmed, and keeps the focus', async ({ page }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  const tenant = page.getByLabel('Organización');
  await tenant.selectOption('fixture-sun');
  // What must not happen has no event to wait for: give a change the time to show.
  await page.waitForTimeout(1000);
  await expect(page.locator('#brand-name')).toHaveText('Teal (ejemplo)');
  await expect(rows(page)).toHaveCount(6);
  await page.getByRole('button', { name: 'Cambiar' }).press('Enter');
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-sun');
  await expect(tenant).toBeFocused();
});

test('a tenant change the server refuses says so and keeps the previous organization', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/shell/tenant', (r) => r.fulfill({ status: 502, json: {} }));
  await switchTo(page, 'fixture-sun');
  await expect(page.locator('#brand-status')).toContainText('No se pudo cambiar de organización: seguís en Teal (ejemplo)');
  await expect(page.locator('#brand-name')).toHaveText('Teal (ejemplo)');
  await expect(page.getByLabel('Organización')).toHaveValue('fixture-teal');
  await expect(page.getByLabel('Organización')).toBeFocused();
});

test('a filter without results in the example data does not claim an empty catalog', async ({ page }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  await page.getByLabel('Estado').selectOption('inactive');
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel('Región', { exact: true }).selectOption({ label: 'Europa' });
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#c-empty')).toHaveText('No hay países que coincidan con los filtros.');
});

test('brand requests of an organization left behind are cancelled', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch;
    const seen: { url: string; signal?: AbortSignal | null }[] = [];
    Object.assign(window, { brandRequests: seen });
    window.fetch = (input, init) => { seen.push({ url: String(input instanceof Request ? input.url : input), signal: init?.signal }); return real(input, init); };
  });
  await signIn(page);
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/api/shell/themes/fixture-sun/active', async (route) => { await held; await route.continue().catch(() => undefined); });
  await switchTo(page, 'fixture-sun');
  const cancelled = () => page.evaluate(() => (window as unknown as { brandRequests: { url: string; signal?: AbortSignal }[] }).brandRequests
    .filter((r) => r.url.includes('/themes/fixture-sun/active')).map((r) => r.signal?.aborted));
  await expect.poll(cancelled).toEqual([false]);
  await switchTo(page, 'fixture-teal');
  await expect.poll(cancelled).toEqual([true]);
  release();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
});

test('a repaint does not discard the organization chosen and not yet confirmed', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/api/shell/themes/fixture-teal/active', async (route) => { await held; await route.continue(); });
  await signIn(page);
  await page.getByLabel('Organización').selectOption('fixture-sun');
  // The brand arriving repaints the chrome.
  release();
  await expect(page.locator('#brand-status')).toContainText('revisión publicada');
  await expect(page.getByLabel('Organización')).toHaveValue('fixture-sun');
});

test('the page keeps a theme, with its contrast and focus ring, while a tenant brand loads', async ({ page, context }) => {
  const hold = async (tenant: string) => {
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route(`**/api/shell/themes/${tenant}/active`, async (route) => { await held; await route.continue(); });
    return async () => { release(); await expect(theme(page)).toHaveAttribute('data-gi-theme', tenant); };
  };
  const stillGi = async () => {
    await expect(theme(page)).toHaveAttribute('data-gi-theme', 'gi');
    await expect(theme(page)).toHaveAttribute('data-gi-scheme', 'dark');
    await expect(theme(page)).toHaveAttribute('data-gi-contrast', 'high');
    // The focus ring is a token of the theme: without one, the outline rule is invalid and nothing is drawn.
    expect(await theme(page).evaluate((e) => getComputedStyle(e).getPropertyValue('--gi-comp-focus-ring').trim())).not.toBe('');
  };
  await page.goto('/');
  await prefer(page, 'scheme', 'dark');
  await prefer(page, 'contrast', 'high');
  await page.locator('#prefs summary').click();
  let release = await hold('fixture-teal');
  await signIn(page);
  await stillGi();
  await release();
  release = await hold('fixture-sun');
  await switchTo(page, 'fixture-sun');
  await stillGi();
  await release();
  // Changed in another tab: the previous tenant's theme gives way to the GI one, not to none.
  await page.unroute('**/api/shell/themes/fixture-teal/active');
  release = await hold('fixture-teal');
  const other = await context.newPage();
  await other.goto('/');
  await switchTo(other, 'fixture-teal');
  await stillGi();
  await release();
});

test('a tenant change made in another tab does not carry the filters over', async ({ page, context }) => {
  await signIn(page, '/m/countries');
  await expect(rows(page)).toHaveCount(6);
  await page.getByLabel('Buscar').fill('peru');
  await expect(page).toHaveURL(/q=peru/);
  const other = await context.newPage();
  await other.goto('/');
  await switchTo(other, 'fixture-sun');
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-sun');
  await expect(page).toHaveURL(/\/m\/countries$/);
  await expect(page.getByLabel('Buscar')).toHaveValue('');
  await expect(rows(page)).toHaveCount(6);
});

test('the sign-in page says the identity is example data', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(page.locator('#examples')).toContainText('usuarios y organizaciones de ejemplo');
});

test('a message from another tab during startup does not leave the tenant without its brand', async ({ page }) => {
  await signIn(page);
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/themes/gi/manifest.json', async (route) => { await held; await route.continue(); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const asked = page.waitForResponse('**/api/shell/context', { timeout: 3000 }).catch(() => undefined);
  await page.evaluate(() => new BroadcastChannel('gi-shell').postMessage('changed'));
  await asked;
  release();
  await expect(theme(page)).toHaveAttribute('data-gi-theme', 'fixture-teal');
  await expect(page.locator('#brand-status')).toContainText('revisión publicada');
});

test('a retry that fails again keeps the focus on the retry button', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/modules/countries/**', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{}' }));
  await page.getByRole('navigation').getByRole('link', { name: 'Países' }).click();
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(retry).toBeVisible();
  await retry.focus();
  const answered = page.waitForResponse('**/api/modules/countries/**');
  await retry.press('Enter');
  await answered;
  await expect(page.locator('#c-error')).toBeVisible();
  await expect(retry).toBeFocused();
});

test('the preferences panel closes when the focus leaves it and with Escape from anywhere', async ({ page }) => {
  await signIn(page);
  await openPrefs(page);
  await page.locator('#pref-density').focus();
  await page.locator('#sign-out').focus();
  await expect(page.locator('#prefs-form')).toBeHidden();
  await openPrefs(page);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Escape');
  await expect(page.locator('#prefs-form')).toBeHidden();
  await openPrefs(page);
  await page.locator('#account').click();
  await expect(page.locator('#prefs-form')).toBeHidden();
});

test('the page says the country data is example data', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('#examples')).toContainText('los datos de países son de ejemplo');
});

// Module administration in real browsers (DESIGN-05). Every test starts its own Shell, in memory, so switching a
// module off never reaches the other suites.
import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';

const expect = baseExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 120_000 });
test.use({ locale: 'es-AR', colorScheme: 'light' });

const PASSWORD = 'e2e-fixture-only';
let server: ChildProcess;
let base: string;

test.beforeEach(async () => {
  server = spawn(process.execPath, ['apps/shell/server/main.mjs', '--port', '0'], {
    env: { ...process.env, GI_SHELL_FIXTURE_PASSWORD: PASSWORD, GI_SHELL_MODULES_STATE: ':memory:', GI_SHELL_IDENTITY: 'fixtures', GI_SHELL_REFERENCE: 'fixtures' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  base = await new Promise((ok, fail) => {
    server.stdout!.on('data', (d) => { const url = /http:\/\/127\.0\.0\.1:\d+/.exec(String(d))?.[0]; if (url) ok(url); });
    server.on('exit', (code) => fail(new Error(`shell server ended: ${code}`)));
  });
});
test.afterEach(() => { server.kill(); });

async function signIn(page: Page, email: string, path = '/') {
  await page.goto(base + path);
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.locator('#sign-out')).toBeVisible();
}
async function switchTo(page: Page, tenantId: string) {
  await page.getByLabel('Organización', { exact: true }).selectOption(tenantId);
  await page.locator('#tenant-field button').click();
  await expect(page.locator('#brand-status')).not.toContainText('Cargando');
}
const countries = (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Países' });
const admin = async (page: Page, tenantId: string) => {
  await page.getByLabel('Organización a administrar').fill(tenantId);
  await page.getByRole('button', { name: 'Ver', exact: true }).click();
  await expect(page.locator('[data-module="countries"]')).toContainText(`En ${tenantId}:`);
};
const api = (page: Page) => page.evaluate(async () => {
  const context = await (await fetch('/api/shell/context')).json();
  return (await fetch('/api/modules/countries/v1/countries', { headers: { 'x-gi-context': context.contextId } })).status;
});

test('[RF-6][RF-7][RF-11] switching a module off and on in two tenants: menu, direct route and operation', async ({ page, browser }) => {
  await signIn(page, 'superadmin@gi.example');
  const context = await browser.newContext({ locale: 'es-AR' });
  const user = await context.newPage();
  await signIn(user, 'admin@gi.example', '/m/countries');
  await expect(user.locator('#c-body tr')).toHaveCount(6);
  const home = await context.newPage();
  await home.goto(base);
  await expect(home.getByRole('link', { name: 'Todos los países' })).toBeVisible();
  await expect(user.getByRole('link', { name: 'Administración' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Administración' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Administración de módulos' })).toBeFocused();
  await admin(page, 'fixture-teal');
  const off = page.locator('#admin-countries-tenant');
  await off.press('Enter');
  await expect(page.locator('#admin-status')).toHaveText('Cambio guardado.');
  await expect(off).toBeFocused();
  await expect(off).toHaveText('Habilitar en la organización');
  await expect(countries(page)).toHaveCount(0); // the superadmin is in that tenant too

  await expect(page.locator('[data-module="countries"]')).toContainText('deshabilitado en la organización');

  // The other person, in the tenant switched off: next operation refused; the pages already open follow at their next
  // check; then the direct route.
  expect(await api(user)).toBe(403);
  for (const open of [user, home]) await open.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(user.getByRole('heading', { name: 'Módulo no disponible' })).toBeVisible();
  await expect(home.getByRole('heading', { name: 'No hay módulos disponibles' })).toBeVisible();
  await expect(countries(home)).toHaveCount(0);
  await home.close();
  await user.goto(`${base}/m/countries`);
  await expect(user.getByRole('heading', { name: 'Módulo no disponible' })).toBeVisible();
  await expect(countries(user)).toHaveCount(0);
  await expect(user.locator('#c-table')).toHaveCount(0);
  // The other tenant keeps it.
  await switchTo(user, 'fixture-sun');
  await expect(countries(user)).toBeVisible();
  expect(await api(user)).toBe(200);

  // Off and on again for all of GI: each tenant keeps its own switch.
  await page.locator('#admin-countries-global').click();
  await expect(page.locator('#admin-countries-global')).toHaveText('Habilitar en todo GI');
  expect(await api(user)).toBe(403);
  await page.locator('#admin-countries-global').click();
  await expect(page.locator('#admin-countries-global')).toHaveText('Deshabilitar en todo GI');
  expect(await api(user)).toBe(200);
  await expect(off).toHaveText('Habilitar en la organización');
  await off.click();
  await expect(countries(page)).toBeVisible();
  await switchTo(user, 'fixture-teal');
  await expect(countries(user)).toBeVisible();
  await countries(user).click();
  await expect(user.locator('#c-body tr')).toHaveCount(6);
  await expect(page.locator('table tbody tr')).toHaveCount(4);
  await context.close();
});

test('[RF-4][RF-11] the administration is not offered or shown to anyone else', async ({ page }) => {
  await signIn(page, 'admin@gi.example', '/admin/modules');
  await expect(page.getByRole('heading', { level: 1, name: 'Página no encontrada' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Administración' })).toHaveCount(0);
  expect(await page.evaluate(async () => (await fetch('/api/shell/admin/modules')).status)).toBe(403);
});

test('[RF-10] a change made on a stale view is refused, and the current state is shown', async ({ page, context }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-sun');
  const other = await context.newPage();
  await other.goto(`${base}/admin/modules`);
  await expect(other.locator('#admin-countries-global')).toBeVisible();
  // The other tab is changed without telling this one, as another operator would.
  expect(await page.evaluate(async () => (await fetch('/api/shell/admin/modules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision: 0, moduleId: 'countries', tenantId: 'fixture-teal', enabled: false }) })).status)).toBe(200);
  await page.locator('#admin-countries-tenant').click();
  await expect(page.locator('#admin-status')).toContainText('Otra persona cambió los módulos');
  await expect(page.locator('#admin-countries-tenant')).toHaveText('Deshabilitar en la organización');
});

test('[RF-11] a change of the granted modules keeps the organization being administered, the message and the focus', async ({ page }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-sun');
  await page.locator('#admin-countries-tenant').click();
  await expect(page.locator('#admin-status')).toHaveText('Cambio guardado.');
  // Another operator switches the module off in the organization this session is in.
  expect(await page.evaluate(async () => (await fetch('/api/shell/admin/modules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision: 1, moduleId: 'countries', tenantId: 'fixture-teal', enabled: false }) })).status)).toBe(200);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(countries(page)).toHaveCount(0);
  await expect(page.getByLabel('Organización a administrar')).toHaveValue('fixture-sun');
  await expect(page.locator('[data-module="countries"]')).toContainText('En fixture-sun:');
  await expect(page.locator('#admin-status')).toHaveText('Cambio guardado.');
  await expect(page.locator('#admin-countries-tenant')).toBeFocused();
});

test('[RF-6] leaving the administration while a change is being read still shows the current modules', async ({ page }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-teal');
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  let asked!: () => void;
  const reading = new Promise<void>((r) => { asked = r; });
  await page.route('**/api/shell/context', async (route) => { asked(); await held; await route.continue(); });
  await page.locator('#admin-countries-tenant').click();
  await reading;
  await page.getByRole('navigation').getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
  release();
  await expect(page.getByRole('heading', { level: 1, name: 'No hay módulos disponibles' })).toBeFocused();
});

/** Holds the next changes before they reach the server, so something else can happen while one is being saved. */
async function holdChanges(page: Page) {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  const sent: string[] = [];
  await page.route('**/api/shell/admin/modules', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent.push(route.request().postData()!);
    await held;
    await route.continue();
  });
  return { sent, release };
}

test('[RF-11] while a change is saved the switches say they wait, and another press is answered, not ignored', async ({ page }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-sun');
  const { sent, release } = await holdChanges(page);
  const global = page.locator('#admin-countries-global');
  const tenant = page.locator('#admin-countries-tenant');
  await global.press('Enter');
  await expect(page.locator('#admin-status')).toHaveText('Guardando el cambio…');
  for (const button of [global, tenant]) await expect(button).toHaveAttribute('aria-disabled', 'true');
  await tenant.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Todavía se está guardando el cambio anterior' })).toBeVisible();
  await expect(tenant).toBeFocused();
  release();
  await expect(page.locator('#admin-status')).toHaveText('Cambio guardado.');
  await expect(global).toHaveText('Habilitar en todo GI');
  for (const button of [global, tenant]) await expect(button).not.toHaveAttribute('aria-disabled', 'true');
  // The second press was not applied, and the slow answer did not pull the focus back to the first.
  await expect(tenant).toBeFocused();
  expect(sent).toHaveLength(1);
});

for (const [focused, then] of [['the page heading', 'the new heading'], ['a link that stays', 'that link'], ['a removed link', 'the heading']] as const) {
  test(`[RF-6] leaving while a change is saved: it is still announced; focus on ${focused} goes to ${then}`, async ({ page, context }) => {
    await signIn(page, 'superadmin@gi.example', '/admin/modules');
    await admin(page, 'fixture-teal');
    const other = await context.newPage();
    await other.goto(base);
    await expect(countries(other)).toBeVisible();
    const { release } = await holdChanges(page);
    await page.locator('#admin-countries-tenant').press('Enter');
    await page.getByRole('navigation').getByRole('link', { name: 'Inicio' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeFocused();
    const link = focused === 'a link that stays' ? page.getByRole('navigation').getByRole('link', { name: 'Administración' })
      : focused === 'a removed link' ? countries(page) : undefined;
    await link?.focus();
    release();
    await expect(page.getByRole('heading', { level: 1, name: 'No hay módulos disponibles' })).toBeVisible();
    await expect(countries(page)).toHaveCount(0);
    await expect(focused === 'a link that stays' ? link! : page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(countries(other)).toHaveCount(0);
  });
}

test('[RF-11] back in the administration before the answer, the new view shows the change', async ({ page }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-sun');
  const { release } = await holdChanges(page);
  await page.locator('#admin-countries-global').press('Enter');
  const nav = page.getByRole('navigation');
  await nav.getByRole('link', { name: 'Inicio' }).click();
  await nav.getByRole('link', { name: 'Administración' }).click();
  await expect(page.locator('#admin-countries-global')).toHaveText('Deshabilitar en todo GI');
  release();
  await expect(page.locator('#admin-countries-global')).toHaveText('Habilitar en todo GI');
});

test('[RF-6] a change that does not touch the module on screen leaves it, its focus and what was typed', async ({ page }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-sun');
  const { release } = await holdChanges(page);
  await page.locator('#admin-countries-tenant').press('Enter');
  await countries(page).click();
  await expect(page.locator('#c-body tr')).toHaveCount(6);
  const search = page.locator('#view input').first();
  await search.fill('arg');
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/shell/context'));
  release();
  await saved;
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('arg');
});

test('[RF-11][RNF-1] the audit keeps the focus when the view is read again', async ({ page }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-sun');
  await page.locator('#admin-countries-tenant').click();
  await expect(page.locator('#admin-status')).toHaveText('Cambio guardado.');
  const audit = page.getByRole('region', { name: 'Auditoría de cambios' });
  await audit.focus();
  // Another operator switches the module off where this session is: the view reads the catalog again.
  expect(await page.evaluate(async () => (await fetch('/api/shell/admin/modules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision: 1, moduleId: 'countries', tenantId: 'fixture-teal', enabled: false }) })).status)).toBe(200);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('table tbody tr')).toHaveCount(2);
  await expect(audit).toBeFocused();
});

test('[RF-6] organizations that changed together with the switch are not lost', async ({ page }) => {
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-teal');
  // What the server answers from now on: one more organization, at the same time as the module goes off.
  await page.route('**/api/shell/context', async (route) => {
    const response = await route.fetch();
    const context = await response.json();
    context.tenants.push({ tenantId: 'fixture-new', name: 'Nueva (ejemplo)', role: 'viewer' });
    await route.fulfill({ response, json: context });
  });
  await page.locator('#admin-countries-tenant').press('Enter');
  await expect(page.locator('#tenant option')).toHaveText(['Teal (ejemplo)', 'Nueva (ejemplo)']);
  await expect(countries(page)).toHaveCount(0);
});

test('[RF-11][RNF-1] each switch is named with its module', async ({ page }) => {
  // The catalog has one module: a second one is added to the answer the page receives.
  await page.route('**/api/shell/admin/modules?*', async (route) => {
    const response = await route.fetch();
    const view = await response.json();
    view.modules.push({ ...view.modules[0], id: 'currencies', title: { es: 'Monedas', en: 'Currencies' } });
    await route.fulfill({ response, json: view });
  });
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await admin(page, 'fixture-teal');
  for (const title of ['Países', 'Monedas']) {
    for (const action of ['Deshabilitar en todo GI', 'Deshabilitar en la organización']) {
      await expect(page.getByRole('button', { name: `${action} ${title}`, exact: true })).toHaveCount(1);
    }
  }
});

test('[RNF-1] accessible, translated and usable at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signIn(page, 'superadmin@gi.example', '/admin/modules');
  await page.locator('#admin-countries-global').click();
  await expect(page.locator('#admin-status')).toHaveText('Cambio guardado.');
  await expect(page.locator('table caption')).toHaveText('Auditoría de cambios');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // axe in Firefox is flaky on this page set; the other two engines cover it, as in the Shell suite.
  if (test.info().project.name !== 'firefox') expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  await page.locator('#prefs summary').click();
  await page.locator('#pref-locale').selectOption('en');
  await expect(page.getByRole('heading', { level: 1, name: 'Module administration' })).toBeVisible();
  await expect(page.locator('#admin-countries-global')).toHaveText('Enable for all of GI');
});

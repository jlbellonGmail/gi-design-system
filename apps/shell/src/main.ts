// GI Shell web (DESIGN-04, DESIGN-05): session, tenant, brand, routes and composition of the available modules. Everything
// shown of a tenant is torn down before the next state appears; the server authorizes every request on its own.
import { createRegistry, matchRoute, moduleHref, mountExtensions, navigation, safeReturnPath, type ModuleInstance, type MountedExtensions, type SessionContext, type ShellLocale, type ShellModule } from '@gi/shell';
import type { UserPreferences } from '@gi/theme-engine';
import globe from 'lucide-static/icons/globe.svg';
import house from 'lucide-static/icons/house.svg';
import box from 'lucide-static/icons/box.svg';
import type { AdminInstance } from './admin.ts';
import { createBrand, type Brand, type BrandState } from './brand.ts';
import { translate, type Key } from './i18n.ts';
import { moduleFetch } from './module-fetch.ts';
import { EXTENSIONS, MODULES } from './modules.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
// Trusted build-time SVG of lucide-static (ISC); nothing from the network is ever set as markup.
const ICONS: Record<string, string> = { globe, house, box };
const icon = (name: string) => { const s = document.createElement('span'); s.innerHTML = ICONS[name] ?? box; const svg = s.querySelector('svg')!; svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false'); return svg; };
type Attrs = Record<string, string | boolean>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== false) node.setAttribute(k, v === true ? '' : v);
  node.append(...children);
  return node;
}

// ------------------------------------------------------------------------------------------------ preferences
const PREFS_KEY = 'gi-shell:prefs:v1';
type Prefs = { locale: ShellLocale; theme: UserPreferences };
const CHOICES = { locale: ['es', 'en'], scheme: ['system', 'light', 'dark'], contrast: ['system', 'standard', 'high'], motion: ['system', 'reduced'], density: ['comfortable', 'compact'] } as const;
const pick = <K extends keyof typeof CHOICES>(k: K, v: unknown): (typeof CHOICES)[K][number] => ((CHOICES[k] as readonly unknown[]).includes(v) ? v : CHOICES[k][0]) as (typeof CHOICES)[K][number];
const toPrefs = (v: Record<string, unknown>): Prefs => ({ locale: pick('locale', v.locale), theme: { v: 1, scheme: pick('scheme', v.scheme), contrast: pick('contrast', v.contrast), motion: pick('motion', v.motion), density: pick('density', v.density) } });
// Interface choices only: nothing about the person or the tenant is stored.
const readPrefs = (): Prefs => {
  try { return toPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>); } catch { return toPrefs({ locale: navigator.language.slice(0, 2) }); }
};
let prefs = readPrefs();
try { if (!localStorage.getItem(PREFS_KEY)) prefs = toPrefs({ locale: navigator.language.slice(0, 2) }); } catch {}

const tr = (k: Key, v?: Record<string, string | number>) => translate(prefs.locale, k, v);

// ------------------------------------------------------------------------------------------------ state
const registry = createRegistry(MODULES);
/** Module administration: a route of the Shell itself, offered only to a superadmin. */
const ADMIN_PATH = '/admin/modules';
/** The organization the operator was administering, so a remount of the view does not move them to another one. */
let administering: { email: string; tenantId: string } | undefined;
for (const r of registry.rejected) console.error(`[gi-shell] module ${r.id} rejected: ${r.reason}`);
let session: SessionContext | undefined;
/** Where identity and reference data come from: known before signing in, to say when they are examples. */
let sources: SessionContext['sources'] | undefined;
/** Tenant of the last session context shown by this page: its filters are not carried to another one. */
let lastTenant: string | undefined;
let brand: Brand | undefined;
/** Settles when the brand engine exists (or cannot): a session applied before then would be left without its brand. */
let brandReady: () => void;
const branding = new Promise<void>((r) => { brandReady = r; });
let brandState: BrandState = { kind: 'gi' };
/** Aborted whenever the session context ends or changes: nothing requested under it may still be applied. */
let scope = new AbortController();
let view: { abort: AbortController; module?: ModuleInstance } = { abort: new AbortController() };
/** Extensions of the chrome live as long as the session context; those of the home page, as long as the view. */
let extensions: MountedExtensions[] = [];
let homeExtensions: MountedExtensions[] = [];
let notice: Key | undefined;
/** Why there is no session on screen; undefined means signed out, the only state that shows the sign-in form. */
let halted: 'loading' | 'nomember' | 'error' | undefined = 'loading';
/** A tenant change or a sign-out is on the wire: nothing may repaint the session until it is answered. */
let leaving = false;
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('gi-shell') : undefined;

function clearView() {
  view.abort.abort();
  try { view.module?.dispose(); } catch (e) { console.error('[gi-shell] module dispose', e); }
  view = { abort: new AbortController() };
  for (const x of homeExtensions) x.dispose();
  homeExtensions = [];
  $('view').replaceChildren();
}

/** Removes everything of the current session context from the page. */
function teardown() {
  scope.abort();
  scope = new AbortController();
  clearView();
  for (const x of extensions) x.dispose();
  extensions = [];
  // Also the hosts of extensions that are still mounting.
  for (const slot of ['header', 'favorites', 'notifications']) $(`ext-${slot}`).replaceChildren();
  session = undefined;
  halted = 'loading';
  brandState = { kind: 'gi' };
  chrome();
}

// ------------------------------------------------------------------------------------------------ chrome
function chrome() {
  document.documentElement.lang = prefs.locale;
  for (const e of document.querySelectorAll<HTMLElement>('[data-i18n]')) e.textContent = tr(e.dataset.i18n as Key);
  for (const e of document.querySelectorAll<HTMLElement>('[data-i18n-aria]')) e.setAttribute('aria-label', tr(e.dataset.i18nAria as Key));
  const route = matchRoute(location.pathname);
  const link = (href: string, label: string, iconName: string, current: boolean) => el('a', { href, 'data-link': true, 'aria-current': current ? 'page' : false }, icon(iconName), label);
  // The links are rebuilt: the one that has the focus keeps it.
  const focused = $('nav').contains(document.activeElement) ? document.activeElement!.getAttribute('href') : null;
  $('nav').replaceChildren(...(session ? [
    link('/', tr('nav.home'), 'house', route.name === 'home'),
    ...navigation(registry.available(session.modules), prefs.locale).map((n) => link(n.href, n.label, n.icon, route.name === 'module' && route.moduleId === n.id)),
    ...(session.superadmin ? [link(ADMIN_PATH, tr('nav.admin'), 'box', location.pathname === ADMIN_PATH)] : []),
  ] : []));
  $('nav').hidden = !session;
  if (focused) $('nav').querySelector<HTMLAnchorElement>(`a[href="${focused}"]`)?.focus();
  const tenant = $<HTMLSelectElement>('tenant');
  // Rebuilt only for another context: a repaint must not discard a choice that has not been confirmed yet.
  if (tenant.dataset.context !== (session?.contextId ?? '')) {
    tenant.dataset.context = session?.contextId ?? '';
    tenant.replaceChildren(...(session?.tenants ?? []).map((t) => el('option', { value: t.tenantId }, t.name)));
    if (session) tenant.value = session.tenant.tenantId;
  }
  $('tenant-field').hidden = !session;
  $('sign-out').hidden = !session;
  $('brand-name').textContent = session?.tenant.name ?? 'GI';
  $('account').textContent = session ? tr('session.signedAs', { email: session.user.email }) : '';
  const examples = sources ? [sources.identity === 'fixtures' && tr('examples.identity'), sources.reference === 'fixtures' && tr('examples.reference')].filter(Boolean) : [];
  $('examples').textContent = examples.join(' ');
  $('examples').hidden = examples.length === 0;
  const name = session?.tenant.name ?? '';
  $('brand-status').textContent = !session ? tr('brand.gi')
    : brandState.kind === 'tenant' ? tr('brand.tenant', { name, revision: brandState.revision })
    : brandState.kind === 'gi' ? tr('brand.gi') : tr(`brand.${brandState.kind}`, { name });
}

// ------------------------------------------------------------------------------------------------ views
const heading = (text: string) => el('h1', { tabindex: '-1' }, text);
function panel(title: string, body: string, action?: HTMLElement) {
  return el('section', { class: 'shell__card' }, heading(title), el('p', {}, body), ...(action ? [action] : []));
}
const button = (label: string, run: () => void) => { const b = el('button', { type: 'button', class: 'gi-button' }, label); b.addEventListener('click', run); return b; };

function loginView() {
  const email = el('input', { class: 'gi-input', id: 'login-email', type: 'email', autocomplete: 'username', required: true });
  const password = el('input', { class: 'gi-input', id: 'login-password', type: 'password', autocomplete: 'current-password', required: true });
  const submit = el('button', { class: 'gi-button', type: 'submit' }, tr('login.submit'));
  const error = el('p', { class: 'shell__alert', role: 'alert', id: 'login-error' }, notice ? tr(notice) : '');
  const form = el('form', {},
    el('div', { class: 'gi-field' }, el('label', { class: 'gi-field__label', for: 'login-email' }, tr('login.email')), email),
    el('div', { class: 'gi-field' }, el('label', { class: 'gi-field__label', for: 'login-password' }, tr('login.password')), password),
    error, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // One attempt at a time: a second one would open a session that signing out could not reach.
    if (submit.getAttribute('aria-disabled') === 'true') return;
    submit.setAttribute('aria-disabled', 'true');
    submit.textContent = tr('login.busy');
    const r = await post('/api/shell/login', { email: email.value, password: password.value });
    password.value = '';
    if (r?.status === 200) { notice = undefined; channel?.postMessage('changed'); await resync({ focus: true }); return; }
    submit.removeAttribute('aria-disabled');
    submit.textContent = tr('login.submit');
    error.textContent = tr(r?.status === 401 ? 'login.invalid' : r?.status === 429 ? 'login.limited' : 'login.unavailable');
    password.focus();
  });
  return el('section', { class: 'shell__card shell__login' }, heading(tr('login.title')), form);
}

function homeView(modules: ShellModule[]) {
  if (!modules.length) return [panel(tr('home.empty.title'), tr('home.empty.body'))];
  return [
    el('div', {}, heading(tr('home.title')), el('p', { class: 'shell__lead' }, tr('home.lead', { tenant: session!.tenant.name }))),
    el('div', { class: 'shell__grid' }, ...modules.map((m) => el('section', { class: 'shell__card' },
      el('h2', {}, icon(m.icon), m.title[prefs.locale]),
      el('p', {}, m.description[prefs.locale]),
      el('ul', {}, ...(m.shortcuts ?? [{ path: '', title: m.title }]).map((s) => el('li', {}, el('a', { href: moduleHref(m.id, s.path), 'data-link': true }, s.title[prefs.locale]))))))),
  ];
}

async function renderRoute({ focus = false } = {}) {
  clearView();
  const mine = view;
  chrome();
  const host = $('view');
  const show = (...nodes: Node[]) => host.replaceChildren(...nodes);
  let title: string;
  if (!session && halted === 'loading') {
    title = tr('loading');
    show(el('p', { role: 'status' }, title));
  } else if (!session && halted) {
    title = tr(halted === 'nomember' ? 'nomember.title' : 'error.title');
    show(halted === 'nomember'
      ? panel(title, tr('nomember.body'), button(tr('session.signOut'), () => void signOut()))
      : panel(title, tr('error.body'), button(tr('error.retry'), () => void resync({ focus: true }))));
  } else if (!session) {
    show(loginView());
    title = tr('login.title');
  } else {
    const route = matchRoute(location.pathname);
    const module = route.name === 'module' ? registry.available(session.modules).find((m) => m.id === route.moduleId) : undefined;
    if (location.pathname === ADMIN_PATH && session.superadmin) {
      title = tr('admin.title');
      await showAdmin(focus);
      if (mine !== view) return;
    } else if (route.name === 'home') {
      show(...homeView(registry.available(session.modules)));
      title = tr('home.title');
    } else if (route.name === 'module' && module) {
      title = module.title[prefs.locale];
      await mountModule(module, route.subpath, focus);
      // Superseded while the module loaded (navigation, tenant change, end of session): nothing else is written.
      if (mine !== view) return;
    } else {
      const home = el('a', { href: '/', 'data-link': true }, tr('notfound.home'));
      title = tr(route.name === 'module' ? 'unavailable.title' : 'notfound.title');
      show(panel(title, route.name === 'module' ? tr('unavailable.body') : '', home));
    }
  }
  document.title = `${title} — GI Shell`;
  if (focus) host.querySelector<HTMLElement>('h1')?.focus();
  if (session && matchRoute(location.pathname).name === 'home') await mountSlot('home', () => { const d = el('div'); host.append(d); return d; });
}

async function showAdmin(focus: boolean) {
  const mine = view;
  const host = el('div', { class: 'shell__view' });
  $('view').replaceChildren(el('p', { role: 'status' }, tr('loading')));
  try {
    const { mountAdmin } = await import('./admin.ts');
    if (mine !== view) return;
    $('view').replaceChildren(host);
    const { email } = session!.user;
    mine.module = mountAdmin({
      host, locale: prefs.locale, tenantId: administering?.email === email ? administering.tenantId : session!.tenant.tenantId,
      signal: mine.abort.signal, expire, resync, picked: (tenantId) => { administering = { email, tenantId }; },
      // Also answered after the view was left: the other tabs and, if it is open again, the new view are told.
      changed: async () => {
        channel?.postMessage('changed');
        await refreshAccess();
        if (mine !== view && location.pathname === ADMIN_PATH) (view.module as AdminInstance | undefined)?.refresh();
      },
    });
    if (focus) host.querySelector<HTMLElement>('h1')?.focus();
  } catch (e) {
    if (mine !== view) return;
    console.error('[gi-shell] administration', e);
    $('view').replaceChildren(panel(tr('module.failed.title'), tr('module.failed.body'), button(tr('error.retry'), () => location.reload())));
    if (focus) $('view').querySelector<HTMLElement>('h1')?.focus();
  }
}

/** The modules of the same context may have changed: the navigation follows without remounting the view. */
async function refreshAccess() {
  const at = scope;
  const { context } = await readContext();
  if (at !== scope || !session || !context || context.contextId !== session.contextId) return;
  // Only the modules are absorbed here: a role or an organization that changed with them takes the full path.
  if (!sameAccess(session, { ...context, modules: session.modules })) return resync();
  const before = session.modules;
  session = context;
  // Left the administration while this was asked: a view that shows what changed was painted with the modules of
  // before. Any other one stays as it is, with its focus and what was typed in it.
  const route = matchRoute(location.pathname);
  const stale = route.name === 'home' ? before.join() !== context.modules.join()
    : route.name === 'module' && before.includes(route.moduleId) !== context.modules.includes(route.moduleId);
  if (stale) await keepingFocus((focus) => renderRoute({ focus })); else await keepingFocus(async () => chrome());
}

/** Repaints without leaving the focus nowhere: what it was on may be gone, and then the page heading takes it. */
async function keepingFocus(repaint: (focus: boolean) => Promise<unknown>) {
  const at = document.activeElement;
  const inView = $('view').contains(at);
  const held = inView || $('nav').contains(at);
  await repaint(inView);
  if (held && document.activeElement === document.body) $('view').querySelector<HTMLElement>('h1')?.focus();
}

async function mountModule(module: ShellModule, subpath: string, focus: boolean) {
  const mine = view;
  const host = el('div', { class: 'shell__view' });
  $('view').replaceChildren(el('p', { role: 'status' }, tr('loading')));
  const apiBase = `/api/modules/${module.id}`;
  try {
    const loaded = await module.load();
    if (mine !== view) return;
    $('view').replaceChildren(host);
    const contextId = session!.contextId;
    const instance = await loaded.mount({
      host, locale: prefs.locale, subpath, search: new URLSearchParams(location.search), signal: mine.abort.signal, apiBase,
      fetch: moduleFetch({ apiBase, origin: location.origin, contextId, signal: mine.abort.signal, current: () => session?.contextId, expire, resync }),
      replaceSearch: (s) => { if (mine === view) history.replaceState(null, '', `${location.pathname}${s.size ? `?${s}` : ''}`); },
    });
    if (mine !== view) { instance.dispose(); return; }
    mine.module = instance;
    if (focus) host.querySelector<HTMLElement>('h1')?.focus();
  } catch (e) {
    if (mine !== view) return;
    console.error(`[gi-shell] module ${module.id}`, e);
    // A failed import stays failed in this page: retrying reloads it.
    $('view').replaceChildren(panel(tr('module.failed.title'), tr('module.failed.body'), button(tr('error.retry'), () => location.reload())));
    if (focus) $('view').querySelector<HTMLElement>('h1')?.focus();
  }
}

async function mountSlot(slot: 'header' | 'home' | 'favorites' | 'notifications', createHost: () => HTMLElement) {
  // The home slot belongs to the view; the chrome ones live as long as the session context, across navigations.
  const signal = slot === 'home' ? view.abort.signal : scope.signal;
  const mounted = await mountExtensions(EXTENSIONS, slot, createHost, { locale: prefs.locale, signal }, (id, e) => console.error(`[gi-shell] extension ${id}`, e));
  if (signal.aborted) mounted.dispose(); else (slot === 'home' ? homeExtensions : extensions).push(mounted);
}

// ------------------------------------------------------------------------------------------------ session
const post = (path: string, body: object) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => undefined);

async function readContext(peek = false): Promise<{ status: number; context?: SessionContext }> {
  try {
    const r = await fetch('/api/shell/context', { headers: peek ? { 'x-gi-peek': '1' } : {} });
    if (r.status === 401) sources = ((await r.json().catch(() => ({}))) as { sources?: SessionContext['sources'] }).sources ?? sources;
    return { status: r.status, context: r.ok ? ((await r.json()) as SessionContext) : undefined };
  } catch { return { status: 0 }; }
}

async function applyContext(context: SessionContext, { focus = false } = {}) {
  teardown();
  session = context;
  sources = context.sources;
  if (lastTenant && lastTenant !== context.tenant.tenantId) history.replaceState(null, '', location.pathname);
  lastTenant = context.tenant.tenantId;
  const signal = scope.signal;
  // The brand does not wait for the module's code. It is requested in the same task as the teardown, so an older
  // context can never apply its brand after a newer one.
  const rendering = renderRoute({ focus });
  await branding;
  if (signal.aborted) return;
  const state = (await brand?.apply(context.tenant.tenantId)) ?? { kind: 'unavailable' as const };
  if (signal.aborted) return;
  brandState = state;
  chrome();
  for (const slot of ['header', 'favorites', 'notifications'] as const) if (!signal.aborted) await mountSlot(slot, () => { const d = el('div'); $(`ext-${slot}`).append(d); return d; });
  await rendering;
}

async function expire() {
  if (!session) return;
  teardown();
  halted = undefined;
  notice = 'login.expired';
  await brand?.reset();
  await renderRoute({ focus: true });
}

/** Asks the server what the session is now and shows exactly that. */
async function resync({ focus = false } = {}) {
  if (leaving) return;
  const at = scope;
  const { status, context } = await readContext();
  // An answer about a session context that has ended since it was asked is not applied.
  if (at !== scope) return;
  if (context) {
    if (session && sameAccess(session, context)) return;
    // Only the modules changed while administering them: the view stays and reads the catalog again.
    if (session && location.pathname === ADMIN_PATH && context.superadmin && sameAccess(session, { ...context, modules: session.modules })) {
      session = context;
      chrome();
      (view.module as AdminInstance | undefined)?.refresh();
      return;
    }
    notice = undefined;
    // Only what the same context may see has changed: the focus is not dropped by repainting it.
    const same = session?.contextId === context.contextId;
    // Signing in returns to the route that asked for it, only if it is a path of this origin.
    const target = safeReturnPath(location.pathname + location.search);
    history.replaceState(null, '', target);
    if (same) await keepingFocus((held) => applyContext(context, { focus: focus || held }));
    else await applyContext(context, { focus });
    return;
  }
  if (status === 401) {
    if (session) return expire();
    halted = undefined;
    return renderRoute({ focus });
  }
  teardown();
  halted = status === 403 ? 'nomember' : 'error';
  await brand?.reset();
  await renderRoute({ focus });
}

/** Same context, role, organizations and modules: what is painted is still what the server would show. */
const sameAccess = (a: SessionContext, b: SessionContext) =>
  a.contextId === b.contextId && a.tenant.role === b.tenant.role && a.modules.join() === b.modules.join() && a.superadmin === b.superadmin
  && a.tenants.map((t) => t.tenantId).join() === b.tenants.map((t) => t.tenantId).join();

async function signOut() {
  const before = session;
  leaving = true;
  teardown();
  // The tenant's logo and theme go now, not when the server answers.
  await brand?.reset();
  const r = await post('/api/shell/logout', {});
  leaving = false;
  if (r?.status !== 200) {
    // Not confirmed: the session is still open, so what it can do is shown again and the sign-out can be retried.
    if (before) await applyContext(before); else await resync({ focus: true });
    $('brand-status').textContent = tr('logout.failed');
    if (before) $('sign-out').focus();
    return;
  }
  channel?.postMessage('changed');
  // Whatever another event restored while signing out goes too.
  teardown();
  halted = undefined;
  notice = undefined;
  history.pushState(null, '', '/');
  await brand?.reset();
  await renderRoute({ focus: true });
}

async function changeTenant(tenantId: string) {
  if (!session || tenantId === session.tenant.tenantId) return;
  // Nothing of the previous tenant stays on screen while the change is made.
  leaving = true;
  teardown();
  await brand?.reset();
  const r = await post('/api/shell/tenant', { tenantId });
  const context = r?.status === 200 ? ((await r.json().catch(() => undefined)) as SessionContext | undefined) : undefined;
  leaving = false;
  if (r?.status === 401) notice = 'login.expired';
  channel?.postMessage('changed');
  if (context) await applyContext(context); else await resync({ focus: true });
  if (!session) return;
  // Not changed: what is on screen is still the previous organization, and it says so.
  if (session.tenant.tenantId !== tenantId) $('brand-status').textContent = tr('tenant.failed', { name: session.tenant.name });
  $('tenant').focus();
}

async function checkSession() {
  if (!session) return;
  const at = scope;
  const { status, context } = await readContext(true);
  if (at !== scope) return;
  if (status === 401) await expire();
  // 403: every membership is gone. Otherwise a revoked module or role is noticed even within the same context.
  else if (status === 403 || (context && session && !sameAccess(session, context))) await resync();
}

// ------------------------------------------------------------------------------------------------ wiring
function navigate(href: string) {
  history.pushState(null, '', href);
  void renderRoute({ focus: true });
}

function wire() {
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest?.('a[data-link]') as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(a.getAttribute('href')!);
  });
  addEventListener('popstate', () => void renderRoute({ focus: true }));
  // A fragment link would be a navigation and remount the view: the skip link only moves the focus.
  document.querySelector('.shell__skip')!.addEventListener('click', (e) => { e.preventDefault(); $('main').focus(); });
  // Choosing does nothing by itself: the organization changes when the choice is confirmed (WCAG 3.2.2).
  $('tenant-field').addEventListener('submit', (e) => { e.preventDefault(); void changeTenant($<HTMLSelectElement>('tenant').value); });
  $('sign-out').addEventListener('click', () => void signOut());
  const form = $<HTMLFormElement>('prefs-form');
  for (const [k, v] of Object.entries({ locale: prefs.locale, ...prefs.theme })) if (k !== 'v') (form.elements.namedItem(k) as HTMLSelectElement).value = String(v);
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', () => {
    const next = toPrefs(Object.fromEntries(new FormData(form)));
    const locale = next.locale !== prefs.locale;
    prefs = next;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ locale: next.locale, ...next.theme })); } catch {}
    void brand?.setPreferences(next.theme);
    if (!locale) return;
    chrome();
    for (const x of [...extensions, ...homeExtensions]) x.setLocale(next.locale);
    // A mounted module keeps its filters and translates itself; every other view is rebuilt.
    if (view.module?.setLocale) { view.module.setLocale(next.locale); document.title = `${$('view').querySelector('h1')?.textContent ?? ''} — GI Shell`; }
    else void renderRoute();
  });
  // The preferences panel never stays over another control: it closes when the focus goes elsewhere and with Escape
  // wherever the focus is, giving it back to its button if it was inside.
  const panel = $<HTMLDetailsElement>('prefs');
  // A press on something that takes no focus leaves the panel too.
  for (const type of ['focusin', 'pointerdown']) document.addEventListener(type, (e) => { if (!panel.contains(e.target as Node)) panel.open = false; });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !panel.open) return;
    const inside = panel.contains(document.activeElement) || document.activeElement === document.body;
    panel.open = false;
    if (inside) panel.querySelector('summary')!.focus();
  });
  channel?.addEventListener('message', () => void resync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkSession(); });
  setInterval(() => void checkSession(), 15_000);
}

async function main() {
  wire();
  chrome();
  $('view').replaceChildren(el('p', { role: 'status' }, tr('loading')));
  try { brand = await createBrand($('app'), $<HTMLImageElement>('brand-logo'), prefs.theme); } catch (e) { console.error('[gi-shell] theme', e); }
  brandReady();
  // A preference chosen while the theme was loading is applied now.
  await brand?.setPreferences(prefs.theme);
  await resync();
}

void main();

// Module administration (DESIGN-05), for the GI superadmin. It is part of the Shell, not a module, so it cannot be
// switched off. The server decides who may see and change anything; this only shows its answers.
import type { Availability, ModuleInstance, ModulePlatform, ShellLocale } from '@gi/shell';
import { translate, type Key } from './i18n.ts';

interface Entry {
  id: string;
  version: string;
  title: Record<ShellLocale, string>;
  description: Record<ShellLocale, string>;
  platforms: ModulePlatform[];
  dependencies: { id: string; minVersion: string }[];
  actions: { id: string; roles: '*' | string[] }[];
  global: boolean;
  tenant: boolean | null;
  availability: Availability | null;
}
interface View { revision: number; tenantId: string | null; modules: Entry[]; rejected: { id: string; reason: string }[]; tenants: { tenantId: string; name: string }[] }
interface Change { revision: number; at: string; actor: string; moduleId: string; tenantId: string | null; before: boolean; after: boolean }

export interface AdminContext {
  host: HTMLElement;
  locale: ShellLocale;
  tenantId: string;
  signal: AbortSignal;
  expire(): Promise<unknown>;
  resync(): Promise<unknown>;
  /** A switch changed: the Shell reads the session again, for this tab and the others. */
  changed(): Promise<unknown>;
  /** The operator chose another organization: it is kept if the view has to be mounted again. */
  picked(tenantId: string): void;
}

export interface AdminInstance extends ModuleInstance {
  /** Reads the catalog again in place: the organization, the message and the focus stay. */
  refresh(): void;
}

type Attrs = Record<string, string | boolean>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== false) node.setAttribute(k, v === true ? '' : v);
  node.append(...children);
  return node;
}

export function mountAdmin(ctx: AdminContext): AdminInstance {
  let locale = ctx.locale;
  let tenantId = ctx.tenantId;
  let view: View | undefined;
  let audit: Change[] = [];
  let message: Key | undefined;
  let failed = false;
  /** One change at a time, and it says so; a newer load makes an older answer irrelevant. */
  let busy = false;
  let turn = 0;
  const tr = (k: Key, v?: Record<string, string | number>) => translate(locale, k, v);
  const onOff = (on: boolean) => tr(on ? 'admin.on' : 'admin.off');

  /**
   * Undefined when the answer must not be shown: superseded, or the session ended or lost the right to it. A null
   * signal is a change on its way: leaving the view does not cancel it, and what it did is still announced.
   */
  async function request<T>(path: string, init?: RequestInit, signal: AbortSignal | null = ctx.signal): Promise<{ status: number; body?: T } | undefined> {
    let r: Response;
    try { r = await fetch(path, { ...init, signal }); }
    catch { return signal?.aborted ? undefined : { status: 0 }; }
    // A view that was left does not end the session on an old answer: the Shell checks it on its own.
    if (r.status === 401) { if (!ctx.signal.aborted) await ctx.expire(); return undefined; }
    if (r.status === 403) { await ctx.resync(); }
    const body = r.ok ? ((await r.json().catch(() => undefined)) as T | undefined) : undefined;
    return signal?.aborted ? undefined : { status: body === undefined && r.ok ? 0 : r.status, body };
  }

  async function load(focus?: string) {
    const mine = ++turn;
    const state = await request<View>(`/api/shell/admin/modules?tenant=${encodeURIComponent(tenantId)}`);
    const log = state && await request<{ entries: Change[] }>('/api/shell/admin/audit');
    if (!state || !log || mine !== turn) return;
    failed = !state.body || !log.body;
    view = state.body;
    audit = log.body?.entries ?? [];
    render(focus);
  }

  /** The switches stay focusable while a change is saved; they only say they cannot be used. */
  function mark() {
    for (const b of ctx.host.querySelectorAll('.admin__switch button')) {
      if (busy) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    }
  }
  function announce(key: Key) {
    message = key;
    if (frame) frame.status.textContent = tr(key);
  }

  async function set(moduleId: string, scope: string | null, enabled: boolean, focus: string) {
    if (!view) return;
    // Not queued: it was decided on a state that the change on the way is about to replace.
    if (busy) return announce('admin.busy');
    busy = true;
    // What has the focus at the press: a press does not focus the button in every browser.
    const held = document.activeElement;
    mark();
    announce('admin.saving');
    try {
      const r = await request<View>('/api/shell/admin/modules', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ revision: view.revision, moduleId, tenantId: scope, enabled }),
      }, null);
      if (!r) return;
      message = r.status === 200 ? 'admin.saved' : r.status === 409 ? 'admin.conflict' : 'admin.failed';
      if (r.status === 200) await ctx.changed();
      // The pressed switch gets the focus, unless the person has moved on: a slow answer does not pull it back.
      await load(document.activeElement === held ? focus : undefined);
    } finally {
      busy = false;
      mark();
    }
  }

  const shown = () => view?.tenantId ?? tenantId;

  function control(m: Entry, scope: 'global' | 'tenant') {
    const on = scope === 'global' ? m.global : m.tenant === true;
    const id = `admin-${m.id}-${scope}`;
    const label = tr(scope === 'global' ? 'admin.global' : 'admin.inTenant', { tenant: shown() });
    // The name is what the button says followed by the module it acts on, which several cards would otherwise share.
    const button = el('button', { type: 'button', class: 'gi-button gi-button--secondary', id, 'aria-labelledby': `${id} admin-${m.id}-title`, 'aria-describedby': `${id}-state`, 'aria-disabled': busy ? 'true' : false },
      tr(on ? `admin.disable.${scope}` : `admin.enable.${scope}`));
    button.addEventListener('click', () => void set(m.id, scope === 'global' ? null : shown(), !on, id));
    return el('div', { class: 'admin__switch' }, el('p', { id: `${id}-state` }, `${label}: ${onOff(on)}`), button);
  }

  function card(m: Entry) {
    const availability = !m.availability ? '' : m.availability.available ? tr('admin.available') : tr(`admin.reason.${m.availability.reason}`);
    const facts: [Key, string][] = [
      ['admin.version', m.version],
      ['admin.platforms', m.platforms.join(', ')],
      ['admin.dependencies', m.dependencies.map((d) => `${d.id} ≥ ${d.minVersion}`).join(', ') || tr('admin.none')],
      ['admin.actions', m.actions.map((a) => `${a.id} (${a.roles === '*' ? tr('admin.anyRole') : a.roles.join(', ')})`).join(', ')],
    ];
    return el('section', { class: 'shell__card', 'data-module': m.id },
      el('h2', { id: `admin-${m.id}-title` }, m.title[locale]),
      el('p', {}, m.description[locale]),
      el('dl', { class: 'admin__facts' }, ...facts.flatMap(([k, v]) => [el('dt', {}, tr(k)), el('dd', {}, v)])),
      control(m, 'global'), control(m, 'tenant'),
      el('p', { class: 'admin__availability' }, tr('admin.availability', { tenant: shown(), state: availability })));
  }

  function auditTable() {
    if (!audit.length) return el('p', {}, tr('admin.audit.empty'));
    const heads: Key[] = ['admin.audit.when', 'admin.audit.who', 'admin.audit.module', 'admin.audit.scope', 'admin.audit.change'];
    return el('div', { class: 'gi-table-region', id: 'admin-audit', role: 'region', 'aria-labelledby': 'admin-audit-caption', tabindex: '0' },
      el('table', { class: 'gi-table' },
        el('caption', { id: 'admin-audit-caption' }, tr('admin.audit.title')),
        el('thead', {}, el('tr', {}, ...heads.map((k) => el('th', { scope: 'col' }, tr(k))))),
        el('tbody', {}, ...audit.map((e) => el('tr', {},
          el('td', {}, new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(e.at))),
          el('td', {}, e.actor), el('td', {}, e.moduleId), el('td', {}, e.tenantId ?? tr('admin.audit.global')),
          el('td', {}, `${onOff(e.before)} → ${onOff(e.after)}`))))));
  }

  /** The heading, the tenant form and the status stay; only their texts and what is below them are repainted. */
  let frame: { input: HTMLInputElement; list: HTMLElement; status: HTMLElement; body: HTMLElement } | undefined;
  function build() {
    const typed = frame?.input.value ?? tenantId;
    const input = el('input', { class: 'gi-input', id: 'admin-tenant', list: 'admin-tenants', autocomplete: 'off', required: true, pattern: '[a-z0-9]([a-z0-9\\-]{0,61}[a-z0-9])?' });
    input.value = typed;
    const list = el('datalist', { id: 'admin-tenants' });
    const form = el('form', { class: 'admin__tenant' },
      el('div', { class: 'gi-field' }, el('label', { class: 'gi-field__label', for: 'admin-tenant' }, tr('admin.tenant')), input), list,
      el('button', { type: 'submit', class: 'gi-button', id: 'admin-show' }, tr('admin.show')));
    form.addEventListener('submit', (e) => { e.preventDefault(); tenantId = input.value.trim(); ctx.picked(tenantId); message = busy ? 'admin.saving' : undefined; void load(); });
    frame = { input, list, status: el('p', { role: 'status', id: 'admin-status' }), body: el('div', { class: 'shell__view' }) };
    ctx.host.replaceChildren(el('h1', { tabindex: '-1', id: 'admin-title' }, tr('admin.title')), el('p', { class: 'shell__lead' }, tr('admin.lead')), form, frame.status, frame.body);
  }

  function render(focus?: string) {
    if (!frame) build();
    const { list, status, body } = frame!;
    // Keep the focus where it was across a repaint, unless the caller says where it goes.
    const active = focus ?? (body.contains(document.activeElement) ? document.activeElement!.id : '');
    status.textContent = message ? tr(message) : '';
    list.replaceChildren(...(view?.tenants ?? []).map((t) => el('option', { value: t.tenantId }, t.name)));
    const content: Node[] = [];
    if (failed) {
      const retry = el('button', { type: 'button', class: 'gi-button', id: 'admin-retry' }, tr('error.retry'));
      retry.addEventListener('click', () => void load('admin-retry'));
      content.push(el('div', { class: 'shell__error', role: 'alert' }, el('p', {}, tr('admin.loadFailed')), retry));
    } else if (!view) content.push(el('p', {}, tr('loading')));
    else {
      for (const r of view.rejected) content.push(el('p', { class: 'shell__alert' }, tr('admin.rejected', { id: r.id, reason: r.reason })));
      content.push(el('div', { class: 'shell__grid' }, ...view.modules.map(card)), auditTable());
    }
    body.replaceChildren(...content);
    if (active) (document.getElementById(active) ?? ctx.host.querySelector<HTMLElement>('h1'))?.focus();
  }

  render();
  void load();
  return {
    refresh() { void load(); },
    setLocale(next) { locale = next; build(); render(); },
    dispose() { turn += 1; ctx.host.replaceChildren(); },
  };
}

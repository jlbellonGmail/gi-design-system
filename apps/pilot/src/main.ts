// Pilot consumer: uses only the installed @gi/* packages. All business data is fictitious.
import { createThemeEngine, readPreferences, readSystem, scriptForLocale, watchSystem, writePreferences, type SystemSignals, type ThemeEngine, type ThemeManifestV1, type UserPreferences } from '@gi/theme-engine';
import { bindField, formatAmount, openDialog, parseAmount } from '@gi/components';
import { Check, CircleCheck, CircleExclamationPoint, CircleQuestionMark, Clock, Globe, Play, Trash2, TriangleExclamationPoint, X } from 'lucide-static';
import { isLocale, t, translate, type Key, type Locale } from './i18n.ts';
import { loadReference, type ReferenceData } from './reference.ts';

const ICONS: Record<string, string> = { check: Check, 'circle-alert': CircleExclamationPoint, 'circle-check': CircleCheck, 'circle-help': CircleQuestionMark, clock: Clock, globe: Globe, play: Play, trash: Trash2, 'triangle-alert': TriangleExclamationPoint, x: X };
const icon = (name: string) => ICONS[name]!.replace('<svg', '<svg aria-hidden="true" focusable="false"');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const USER = 'demo-user';
const MOVEMENTS = [
  { client: 'Cliente Ficticio Uno S.A.', status: 'ok', ars: 1250000.5, usd: 1180.25 },
  { client: 'Comercio de Prueba SRL', status: 'pending', ars: 98765.43, usd: 93.2 },
  { client: 'Distribuidora Ejemplo', status: 'late', ars: 456789, usd: 431 },
  { client: 'Servicios Demo', status: 'ok', ars: 15000, usd: 14.15 },
] as const;
const STATUS = { ok: ['success', 'circle-check', 'st.ok'], pending: ['warning', 'clock', 'st.pending'], late: ['danger', 'triangle-alert', 'st.late'] } as const;

const fill = (root: ParentNode = document) => { for (const el of root.querySelectorAll<HTMLElement>('[data-gi-icon]')) el.outerHTML = icon(el.dataset.giIcon!); };

async function main() {
  fill();
  const index: Record<string, { manifest: string; status: string }> = await (await fetch('/pilot/themes/index.json')).json();
  const manifests: Record<string, ThemeManifestV1> = {};
  await Promise.all(Object.entries(index).map(async ([id, e]) => { manifests[id] = await (await fetch(`/pilot/themes/${e.manifest.replace(/^themes\//, '')}`)).json(); }));
  const base = (m: ThemeManifestV1) => `/pilot/themes/${m.tenantId}/r${m.brandRevision}/`;
  const scope = $('app');
  const url = new URL(location.href);
  let tenant = url.searchParams.get('tenant') ?? localStorage.getItem('gi-pilot-tenant') ?? 'gi';
  if (!manifests[tenant]) tenant = 'gi';
  const requested = url.searchParams.get('locale');
  let locale: Locale = isLocale(requested) ? requested : 'es-AR';
  let reference: ReferenceData | 'loading' | 'unavailable' = 'loading';
  const tr = (k: Key, v?: Record<string, string | number>) => t(locale, k, v);
  const nameOf = (id: string) => (id === 'gi' ? 'GI' : id === 'fixture-teal' || id === 'fixture-sun' ? tr(`name.${id}`) : id);
  const intl = () => (locale === 'es-AR' ? 'es-AR' : locale);
  const prefs = (): UserPreferences => readPreferences(localStorage, tenant, USER) ?? { v: 1, scheme: 'system', contrast: 'system', motion: 'system' };

  const engine: ThemeEngine = createThemeEngine({
    scope, authorize: (id) => id in manifests, artifactBase: base, fallback: manifests.gi,
    preferences: prefs(), system: readSystem(window), script: scriptForLocale(locale, manifests[tenant]!.contexts.script),
    onError: (e) => { $('status').textContent = tr('status.themeError', { code: e.code }); },
  });
  const onSystem = (s: SystemSignals) => { describeSystem(s); void engine.setPreferences(prefs(), s).then(showMotion); };
  let stopWatch = watchSystem(window, prefs(), onSystem);

  const controls = { scheme: $<HTMLSelectElement>('scheme'), contrast: $<HTMLSelectElement>('contrast'), density: $<HTMLSelectElement>('density'), motion: $<HTMLSelectElement>('motion'), locale: $<HTMLSelectElement>('locale'), tenant: $<HTMLSelectElement>('tenant') };

  /** "System (Dark)": the option says what the operating system currently resolves to. */
  function describeSystem(s: SystemSignals = readSystem(window)) {
    const value = { scheme: tr(s.dark ? 'opt.dark' : 'opt.light'), contrast: tr(s.moreContrast ? 'opt.high' : 'opt.standard'), motion: tr(s.reducedMotion ? 'opt.reduced' : 'opt.motionStandard') };
    for (const o of document.querySelectorAll<HTMLOptionElement>('option[data-system]')) o.textContent = tr('opt.system', { value: value[o.dataset.system as keyof typeof value] });
  }
  function showMotion() {
    const ms = parseFloat(getComputedStyle(scope).getPropertyValue('--gi-sys-motion-duration-long')) || 0;
    $('motion-readout').textContent = tr('motion.readout', { ms, mode: tr(scope.dataset.giMotion === 'reduced' ? 'motion.modeReduced' : 'motion.modeStandard') });
  }
  function renderTable() {
    const money = (v: number, c: 'ARS' | 'USD') => formatAmount(v, c, intl());
    const tbody = $('movements').querySelector('tbody')!;
    // Status by text + icon, not color alone.
    tbody.innerHTML = MOVEMENTS.map((m) => {
      const [tone, ic, label] = STATUS[m.status];
      return `<tr><th scope="row">${m.client}</th><td><span class="gi-badge gi-badge--${tone}">${icon(ic)}${tr(label)}</span></td><td class="gi-num">${money(m.ars, 'ARS')}</td><td class="gi-num">${money(m.usd, 'USD')}</td></tr>`;
    }).join('');
    $('total-ars').textContent = money(MOVEMENTS.reduce((s, m) => s + m.ars, 0), 'ARS');
    $('total-usd').textContent = money(MOVEMENTS.reduce((s, m) => s + m.usd, 0), 'USD');
    // Column headers: currency names from the reference catalog in the current language, when it has them.
    for (const c of ['ARS', 'USD'] as const) {
      const name = typeof reference === 'object' ? reference.currencies[c]?.name : null;
      $(`head-${c.toLowerCase()}`).textContent = name ? tr('table.currency', { name, code: c }) : tr(c === 'ARS' ? 'table.ars' : 'table.usd');
    }
  }
  function renderReference() {
    const box = $('reference-data');
    if (reference === 'loading' || reference === 'unavailable') { box.innerHTML = `<p>${tr(reference === 'loading' ? 'ref.loading' : 'ref.unavailable')}</p>`; return; }
    const r = reference;
    // Catalog values are external data: escaped, never interpreted as markup.
    const esc = (s: string | number) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const name = (n: string | null) => (n === null ? `— (${tr('ref.untranslated')})` : esc(n));
    const row = (label: string, value: string) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
    box.innerHTML = `<dl class="app__facts">${[
      r.country ? row(tr('ref.country'), `${name(r.country.name)} · ${esc(r.country.alpha2)} / ${esc(r.country.alpha3)} · +${esc(r.country.calling_code)}`) : '',
      ...(['ARS', 'USD'] as const).map((c) => { const x = r.currencies[c]; return x ? row(`${tr('ref.currency')} ${c}`, `${name(x.name)} · ${esc(x.numeric_code)} · ${tr('ref.minor', { n: esc(x.minor_units) })}`) : ''; }),
    ].join('')}</dl><p class="app__hint">GI-COMMON-REFERENCE · snapshot ${esc(r.snapshots.join(' / '))}</p>`;
  }
  async function refreshReference() {
    reference = 'loading';
    renderReference();
    const wanted = locale;
    const r = await loadReference(locale);
    if (wanted !== locale) return; // a newer language was chosen meanwhile
    reference = r ?? 'unavailable';
    renderReference();
    renderTable();
  }
  const sync = () => {
    const p = prefs();
    controls.tenant.innerHTML = Object.keys(manifests).map((id) => `<option value="${id}">${nameOf(id)}</option>`).join('');
    controls.tenant.value = tenant; controls.locale.value = locale;
    controls.scheme.value = p.scheme ?? 'system'; controls.contrast.value = p.contrast ?? 'system'; controls.motion.value = p.motion ?? 'system';
    controls.density.value = p.density ?? manifests[tenant]!.defaults.density;
    const dir = locale === 'ar' || locale === 'he' ? 'rtl' : 'ltr';
    scope.setAttribute('lang', locale); scope.setAttribute('dir', dir);
    document.documentElement.lang = locale;
    document.title = tr('title');
    translate(document, locale);
    describeSystem();
    $('brand-name').textContent = tr('bar.brand', { name: nameOf(tenant) });
    const notice = $('notice');
    notice.hidden = manifests[tenant]!.status !== 'fixture';
    notice.textContent = tr('notice.fixture');
    $('script-sample').textContent = tr('sample');
    for (const [id, x] of [['compare-a', 'gi'], ['compare-b', 'fixture-teal']] as const) $(id).querySelector('.app__preview-name')!.textContent = nameOf(x);
    renderTable();
    renderReference();
  };
  const apply = async () => {
    sync();
    await engine.setPreferences(prefs(), readSystem(window), scriptForLocale(locale, manifests[tenant]!.contexts.script));
    showMotion();
  };

  controls.tenant.addEventListener('change', async () => {
    tenant = controls.tenant.value;
    localStorage.setItem('gi-pilot-tenant', tenant);
    stopWatch(); stopWatch = watchSystem(window, prefs(), onSystem);
    sync();
    await engine.setPreferences(prefs(), readSystem(window), scriptForLocale(locale, manifests[tenant]!.contexts.script)).catch(() => undefined);
    await engine.load(manifests[tenant]!).catch(() => undefined);
    showMotion();
    $('status').textContent = tr('status.brand', { name: nameOf(tenant) });
  });
  for (const k of ['scheme', 'contrast', 'density', 'motion'] as const) {
    controls[k].addEventListener('change', async () => {
      writePreferences(localStorage, tenant, USER, { ...prefs(), [k]: controls[k].value } as UserPreferences);
      stopWatch(); stopWatch = watchSystem(window, prefs(), onSystem);
      await apply();
    });
  }
  controls.locale.addEventListener('change', async () => {
    if (!isLocale(controls.locale.value)) return;
    locale = controls.locale.value;
    await apply();
    void refreshReference();
  });

  sync();
  await engine.load(manifests[tenant]!);
  showMotion();
  void refreshReference();

  // Two brands at once: independent scopes and engines.
  for (const [id, x] of [['compare-a', 'gi'], ['compare-b', 'fixture-teal']] as const) {
    await createThemeEngine({ scope: $(id), authorize: (y) => y === x, artifactBase: base }).load(manifests[x]!);
  }

  // Motion: the dot travels with the theme's long duration and standard easing; reduced motion makes it 0 ms.
  $('motion-play').addEventListener('click', () => { $('motion-dot').classList.toggle('app__motion-dot--end'); showMotion(); });

  // Form + dialog.
  const amount = $<HTMLInputElement>('amount');
  const field = bindField(amount, $('amount-error'), (v) => (!v.trim() ? tr('err.required') : parseAmount(v) === undefined ? tr('err.invalid') : undefined));
  $<HTMLFormElement>('payment').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!field.validate()) { amount.focus(); return; }
    const value = formatAmount(parseAmount(amount.value)!, 'ARS', intl());
    const ref = $<HTMLInputElement>('reference').value;
    $('confirm-body').textContent = ref ? tr('dialog.bodyRef', { amount: value, ref }) : tr('dialog.body', { amount: value });
    const result = await openDialog($<HTMLDialogElement>('confirm'), $('submit'));
    $('status').textContent = tr(result === 'confirm' ? 'status.registered' : 'status.cancelled');
  });
  $('help').addEventListener('click', () => { $('status').textContent = tr('status.help'); });
  $('void').addEventListener('click', () => { $('status').textContent = tr('status.voided'); });
  (window as unknown as { giPilot: unknown }).giPilot = { engine, ready: true };
}

void main();

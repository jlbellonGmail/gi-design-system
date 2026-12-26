// Countries module of the Shell. The data source, contract validation, columns, search, table renderer and texts are
// the consumer's own (vendor/gi-common-reference, GI-COMMON-REFERENCE spec 008), unchanged; this file only composes
// them inside the Shell, which owns session, tenant brand, language and theme. Read only.
import type { ModuleContext, ModuleInstance, ModuleView, ShellLocale } from '@gi/shell';
import { COLUMNS, type Lookups } from '../../vendor/gi-common-reference/countries/columns.ts';
import type { Country, Region, StatusFilter, Subregion } from '../../vendor/gi-common-reference/countries/contract.ts';
import { searchCountries, sortByName } from '../../vendor/gi-common-reference/countries/search.ts';
import { SourceError, httpCountriesSource } from '../../vendor/gi-common-reference/countries/source.ts';
import { renderCountriesTable } from '../../vendor/gi-common-reference/countries/table.ts';
import { intlLocale, t, type Key } from '../../vendor/gi-common-reference/i18n.ts';

const STATUS: readonly StatusFilter[] = ['active', 'inactive', 'all'];

// Static markup only: every value from the catalog is set as text by the renderer and by `option`.
const TEMPLATE = `
<div><h1 tabindex="-1" data-t="app.title"></h1><p class="shell__lead" data-t="app.lead"></p></div>
<section class="shell__card" aria-labelledby="c-filters">
  <h2 id="c-filters" data-t="filters.title"></h2>
  <form class="countries__row" role="search">
    <div class="gi-field countries__control countries__control--wide">
      <label class="gi-field__label" for="c-search" data-t="filters.search"></label>
      <input class="gi-input" id="c-search" type="search" autocomplete="off" aria-describedby="c-search-hint">
      <p class="gi-field__hint" id="c-search-hint" data-t="filters.searchHint"></p>
    </div>
    <div class="gi-field countries__control"><label class="gi-field__label" for="c-status" data-t="filters.status"></label>
      <select class="gi-input" id="c-status"><option value="active" data-t="status.active"></option><option value="inactive" data-t="status.inactive"></option><option value="all" data-t="status.all"></option></select></div>
    <div class="gi-field countries__control"><label class="gi-field__label" for="c-region" data-t="filters.region"></label><select class="gi-input" id="c-region"></select></div>
    <div class="gi-field countries__control"><label class="gi-field__label" for="c-subregion" data-t="filters.subregion"></label><select class="gi-input" id="c-subregion"></select></div>
    <button class="gi-button gi-button--secondary" type="reset" data-t="filters.clear"></button>
  </form>
</section>
<section class="shell__card" aria-labelledby="c-caption">
  <div class="countries__summary">
    <p id="c-count" tabindex="-1" role="status"></p>
    <p id="c-snapshot" class="countries__secondary"></p>
  </div>
  <div id="c-error" class="shell__error" role="alert" hidden>
    <h2 data-t="error.title"></h2>
    <p id="c-error-body"></p>
    <button class="gi-button" type="button" id="c-retry" data-t="error.retry"></button>
  </div>
  <div class="gi-table-region countries__table-region" role="region" aria-labelledby="c-caption" tabindex="0" id="c-region-table">
    <table class="gi-table countries__table" id="c-table" aria-busy="true">
      <caption id="c-caption" data-t="table.caption"></caption>
      <thead><tr id="c-head"></tr></thead>
      <tbody id="c-body"></tbody>
    </table>
  </div>
  <p id="c-empty" class="countries__secondary" hidden></p>
</section>`;

function mount(context: ModuleContext): ModuleInstance {
  const { host } = context;
  host.innerHTML = TEMPLATE;
  const $ = <T extends HTMLElement>(id: string) => host.querySelector<T>(`#${id}`)!;
  const source = httpCountriesSource(context.apiBase, context.fetch);
  const form = host.querySelector('form')!;
  const search = $<HTMLInputElement>('c-search');
  const status = $<HTMLSelectElement>('c-status');
  const region = $<HTMLSelectElement>('c-region');
  const subregion = $<HTMLSelectElement>('c-subregion');
  const table = $<HTMLTableElement>('c-table');

  let locale: ShellLocale = context.locale;
  const tr = (k: Key, v?: Record<string, string | number>) => t(locale, k, v);
  let rows: Country[] = [];
  let snapshot: number | null | undefined;
  let lookups: Lookups = { regions: new Map(), subregions: new Map() };
  let activeSubregions: Subregion[] = [];
  let lookupsFor: ShellLocale | undefined;
  let initialRegion = context.search.get('region') ?? '';
  let initialSubregion = context.search.get('subregion') ?? '';
  let seq = 0;
  let inflight: AbortController | undefined;

  const translate = () => {
    for (const el of host.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = tr(el.dataset.t as Key);
  };
  const option = (value: string, label: string) => { const o = document.createElement('option'); o.value = value; o.textContent = label; return o; };
  type Named = { name: string | null; code: string | null };
  const label = (x: Named) => x.name ?? `${x.code ?? '—'} · ${tr('missing.translation')}`;
  const byName = (a: Named, b: Named) => label(a).localeCompare(label(b), intlLocale(locale));
  const fillRegions = (list: Region[], keep: string) => {
    region.replaceChildren(option('', tr('filters.all')), ...[...list].sort(byName).map((r) => option(r.region_id, label(r))));
    region.value = list.some((r) => r.region_id === keep) ? keep : '';
  };
  const fillSubregions = (keep: string) => {
    const visible = activeSubregions.filter((s) => !region.value || s.region_id === region.value).sort(byName);
    subregion.replaceChildren(option('', tr('filters.all')), ...visible.map((s) => option(s.subregion_id, label(s))));
    subregion.value = visible.some((s) => s.subregion_id === keep) ? keep : '';
    subregion.disabled = visible.length === 0;
  };

  const syncSearch = () => {
    const u = new URLSearchParams();
    const set = (k: string, v: string, d = '') => { if (v && v !== d) u.set(k, v); };
    set('status', status.value, 'active'); set('region', region.value); set('subregion', subregion.value); set('q', search.value.trim());
    context.replaceSearch(u);
  };

  const render = () => {
    const shown = sortByName(searchCountries(rows, search.value), intlLocale(locale));
    renderCountriesTable($<HTMLTableSectionElement>('c-body'), $<HTMLTableRowElement>('c-head'), shown, COLUMNS, lookups, {
      header: (c) => tr(c.label), missing: (k) => tr(`missing.${k}`), status: (s) => tr(`status.${s}`),
    });
    table.setAttribute('aria-busy', 'false');
    const nf = new Intl.NumberFormat(intlLocale(locale));
    $('c-count').textContent = tr('result.count', { shown: nf.format(shown.length), total: nf.format(rows.length) });
    $('c-snapshot').textContent = snapshot === undefined ? '' : snapshot === null ? tr('result.snapshotNone') : tr('result.snapshot', { version: snapshot });
    $('c-empty').hidden = shown.length > 0;
    $('c-empty').textContent = rows.length === 0 && snapshot === null ? tr('result.none') : tr('result.empty');
    $('c-region-table').hidden = shown.length === 0;
    syncSearch();
  };

  const showError = (e: unknown) => {
    rows = []; snapshot = undefined;
    $('c-body').replaceChildren();
    $('c-region-table').hidden = true;
    $('c-empty').hidden = true;
    $('c-count').textContent = '';
    $('c-snapshot').textContent = '';
    $('c-error-body').textContent = tr('error.body', { detail: e instanceof SourceError ? e.message : 'error' });
    $('c-error').hidden = false;
    table.setAttribute('aria-busy', 'false');
  };

  /** The last request wins; a failure shows no data. */
  async function load(): Promise<boolean> {
    const mine = ++seq;
    inflight?.abort();
    inflight = new AbortController();
    const signal = AbortSignal.any([inflight.signal, context.signal]);
    const current = () => mine === seq && !signal.aborted;
    $('c-error').hidden = true;
    table.setAttribute('aria-busy', 'true');
    $('c-count').textContent = tr('result.loading');
    try {
      const loadLocale = locale;
      const localeId = await source.localeId(loadLocale, signal);
      if (lookupsFor !== loadLocale) {
        const [regions, oldRegions, subregions, oldSubregions] = await Promise.all([
          source.regions(localeId, signal), source.regions(localeId, signal, 'inactive'),
          source.subregions(localeId, undefined, signal), source.subregions(localeId, undefined, signal, 'inactive'),
        ]);
        if (!current()) return false;
        lookups = { regions: new Map([...oldRegions, ...regions].map((r) => [r.region_id, r])), subregions: new Map([...oldSubregions, ...subregions].map((s) => [s.subregion_id, s])) };
        fillRegions(regions, region.value || initialRegion);
        activeSubregions = subregions;
        fillSubregions(subregion.value || initialSubregion);
        initialRegion = initialSubregion = '';
        lookupsFor = loadLocale;
      }
      const result = await source.countries({ status: (STATUS.includes(status.value as StatusFilter) ? status.value : 'active') as StatusFilter, regionId: region.value || undefined, subregionId: subregion.value || undefined, localeId }, signal);
      if (!current()) return false;
      rows = result.countries;
      snapshot = result.snapshotVersion;
      render();
      return true;
    } catch (e) {
      if ((e as Error).name !== 'AbortError' && current()) showError(e);
      return false;
    }
  }

  translate();
  const initialStatus = context.search.get('status') as StatusFilter | null;
  if (initialStatus && STATUS.includes(initialStatus)) status.value = initialStatus;
  search.value = context.search.get('q') ?? '';
  form.addEventListener('submit', (e) => e.preventDefault());
  search.addEventListener('input', () => { if (snapshot !== undefined) render(); });
  status.addEventListener('change', () => void load());
  region.addEventListener('change', () => { fillSubregions(''); void load(); });
  subregion.addEventListener('change', () => void load());
  form.addEventListener('reset', () => { setTimeout(() => { status.value = 'active'; region.value = ''; fillSubregions(''); void load(); }); });
  $('c-retry').addEventListener('click', async () => {
    // The button disappears with the error: the focus moves to the results, never to the page.
    if (await load()) ($('c-region-table').hidden ? $('c-count') : $('c-region-table')).focus();
    else if (!$('c-error').hidden) $('c-retry').focus();
  });
  void load();

  return {
    setLocale(next) { locale = next; translate(); void load(); },
    dispose() { seq++; inflight?.abort(); rows = []; host.replaceChildren(); },
  };
}

export const view: ModuleView = { mount };

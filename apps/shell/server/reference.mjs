// Reference data behind the Countries module: the public read-only API of GI-COMMON-REFERENCE through an allowlist,
// or labelled example data with the same contract when no Reference service is used.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Unavailable } from './providers.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The routes the Countries screen uses, each with the module action it needs and the parameters its contract defines. */
export const REFERENCE_ROUTES = [
  { action: 'read', path: /^\/v1\/countries$/, params: { status: /^(active|inactive|all)$/, region_id: UUID, subregion_id: UUID, locale_id: UUID } },
  { action: 'read', path: /^\/v1\/regions$/, params: { status: /^(active|inactive)$/, locale_id: UUID } },
  { action: 'read', path: /^\/v1\/subregions$/, params: { region_id: UUID, status: /^(active|inactive)$/, locale_id: UUID } },
  { action: 'read', path: /^\/v1\/locales\/by-code\/[a-z]{2,3}$/, params: {} },
];

/** The allowed route for this path and query, or undefined. */
export function referenceRoute(path, params) {
  const route = REFERENCE_ROUTES.find((r) => r.path.test(path));
  return route && [...params].every(([k, v]) => Object.hasOwn(route.params, k) && route.params[k].test(v) && params.getAll(k).length === 1) ? route : undefined;
}

export function httpReference({ url, fetchFn = fetch, timeoutMs = 15_000 }) {
  return {
    kind: 'http',
    async get(path, params) {
      try {
        const r = await fetchFn(new URL(`${path}${params.size ? `?${params}` : ''}`, url), { redirect: 'error', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
        return { status: r.status, body: await r.text() };
      } catch { throw new Unavailable('reference service unreachable'); }
    },
  };
}

export function fixturesReference(file = fileURLToPath(new URL('../fixtures/reference.json', import.meta.url))) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const localeCode = (params) => Object.entries(data.locales).find(([, id]) => id === params.get('locale_id'))?.[0];
  // Names exist per locale, as in the contract: without a known locale_id there is no name.
  const localize = (params) => ({ names, officials, ...row }) => {
    const l = localeCode(params);
    return { ...row, name: names?.[l] ?? null, ...(officials ? { official_name: officials[l] ?? null } : {}) };
  };
  const ok = (body) => ({ status: 200, body: JSON.stringify({ snapshot_version: data.snapshot_version, data: body }) });
  return {
    kind: 'fixtures',
    async get(path, params) {
      const code = /^\/v1\/locales\/by-code\/([a-z]+)$/.exec(path)?.[1];
      if (code) return Object.hasOwn(data.locales, code) ? ok({ locale_id: data.locales[code], code, status: 'active', iana_deprecated: false, replacement_locale_id: null }) : { status: 404, body: '{}' };
      const status = params.get('status') ?? 'active';
      const where = (row) => (status === 'all' || row.status === status)
        && (!params.get('region_id') || row.region_id === params.get('region_id'))
        && (!params.get('subregion_id') || row.subregion_id === params.get('subregion_id'));
      const table = { '/v1/countries': data.countries, '/v1/regions': data.regions, '/v1/subregions': data.subregions }[path];
      return table ? ok(table.filter(where).map(localize(params))) : { status: 404, body: '{}' };
    },
  };
}

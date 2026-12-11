// GI-COMMON-REFERENCE as a real consumer: its public read-only HTTP API (through the dev server's read-only proxy
// at /api/reference/), with a generous timeout: local loopback stalls of ~10 s are documented in docs/ROADMAP.md.
// Names come in the requested language or null: the catalog has no fallback and neither do we.
export interface RefCountry { alpha2: string; alpha3: string; calling_code: string; name: string | null }
export interface RefCurrency { alphabetic_code: string; numeric_code: string; minor_units: number; name: string | null }
export interface ReferenceData { country?: RefCountry; currencies: Partial<Record<'ARS' | 'USD', RefCurrency>>; snapshots: number[] }

const get = async <T>(path: string): Promise<{ snapshot_version: number; data: T } | undefined> => {
  const r = await fetch(`/api/reference${path}`, { signal: AbortSignal.timeout(15_000) });
  return r.ok ? r.json() : undefined;
};

/** undefined when the service is unavailable or answers only in part: an incomplete answer is never shown as if it were
 * the catalog. Language = the primary subtag (the catalog's locale codes). */
export async function loadReference(locale: string): Promise<ReferenceData | undefined> {
  try {
    const lang = await get<{ locale_id: string }>(`/v1/locales/by-code/${locale.split('-')[0]}`);
    if (!lang) return undefined;
    const q = `?locale_id=${encodeURIComponent(lang.data.locale_id)}`;
    const [country, ars, usd] = await Promise.all([get<RefCountry>(`/v1/countries/by-alpha2/AR${q}`), get<RefCurrency>(`/v1/currencies/by-code/ARS${q}`), get<RefCurrency>(`/v1/currencies/by-code/USD${q}`)]);
    if (!country || !ars || !usd) return undefined;
    const snapshots = [...new Set([lang, country, ars, usd].map((x) => x.snapshot_version))];
    return { country: country.data, currencies: { ARS: ars.data, USD: usd.data }, snapshots };
  } catch {
    return undefined;
  }
}

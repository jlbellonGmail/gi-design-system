// The authorized catalog: every document the GI resolver may load, plus the governance contracts.
// External references resolve only inside the catalog (provenance policy); the build never fetches.
import { loadResolver, type JsonObject, type JsonValue, type LoadedResolver } from '@gi/dtcg';
import type { Conventions, Ownership } from './governance.ts';

export interface ContrastPairs {
  thresholds: Record<'text' | 'large-text' | 'non-text', { standard: number; high: number }>;
  pairs: { fg: string; bg: string; kind: 'text' | 'large-text' | 'non-text' }[];
}

export interface Catalog {
  /** Version of the token catalog (packages/tokens). */
  tokenVersion: string;
  tokenContractMajor: number;
  profileVersion: string;
  engineRange: string;
  /** Path of the resolver inside the catalog, e.g. "resolvers/gi.resolver.json". */
  resolverPath: string;
  /** Catalog documents by path relative to the catalog root (POSIX separators). */
  files: Record<string, JsonObject>;
  contracts: { ownership: Ownership; conventions: Conventions; contrastPairs: ContrastPairs; themeSpecSchema: JsonObject; themeManifestSchema: JsonObject };
  /** Brands shipped with the catalog: GI (provisional palette) and fictitious fixtures. */
  brands: Record<string, { path: string; status: 'provisional' | 'fixture' | 'approved' }>;
}

export const CATALOG_SCHEME = 'gi-catalog:';
const urlOf = (path: string) => new URL(`${CATALOG_SCHEME}/${path}`);
const pathOf = (u: URL) => u.pathname.replace(/^\//, '');

/** Loads the catalog resolver with `brand` as the single source of the brand set. */
export async function loadThemeResolver(catalog: Catalog, brand: JsonObject): Promise<LoadedResolver> {
  const doc = structuredClone(catalog.files[catalog.resolverPath]!) as JsonObject;
  const sets = doc.sets as JsonObject;
  sets.brand = { ...(sets.brand as JsonObject), sources: [brand] };
  return loadResolver(doc, {
    baseUrl: urlOf(catalog.resolverPath),
    isAllowed: (u) => u.protocol === CATALOG_SCHEME && Object.hasOwn(catalog.files, pathOf(u)),
    loadDocument: async (u) => structuredClone(catalog.files[pathOf(u)]!) as JsonValue,
  });
}

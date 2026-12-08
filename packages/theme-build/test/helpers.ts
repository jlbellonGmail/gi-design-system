import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { JsonObject } from '@gi/dtcg';
import { compileTheme, loadCatalogFromRepo, type Catalog, type CompileResult } from '@gi/theme-build';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const catalog = loadCatalogFromRepo(ROOT);
export const freshCatalog = (): Catalog => structuredClone(catalog);
export const brandDoc = (id: string): JsonObject => structuredClone(catalog.files[catalog.brands[id]!.path]!);

const cache = new Map<string, Promise<CompileResult>>();
/** Compiles a catalog brand once per test process. */
export function compiled(id: string): Promise<CompileResult> {
  if (!cache.has(id)) cache.set(id, compileTheme({ catalog, tenantId: id, revision: 1, brand: brandDoc(id), status: catalog.brands[id]!.status }));
  return cache.get(id)!;
}

export const compileWith = (brand: JsonObject, cat: Catalog = catalog, tenantId = 'tenant-test') =>
  compileTheme({ catalog: cat, tenantId, revision: 1, brand, status: 'tenant' });

export const hexColor = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return { colorSpace: 'srgb', components: [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255), hex: h };
};
export const codes = (r: CompileResult) => [...new Set(r.errors.map((e) => e.code))].sort();

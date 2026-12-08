// Node-only: reads the catalog from the repository working tree, or the packed catalog.json shipped in dist.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { JsonObject } from '@gi/dtcg';
import type { Catalog } from './catalog.ts';

const read = (p: string): JsonObject => JSON.parse(readFileSync(p, 'utf8')) as JsonObject;
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

export function loadCatalogFromRepo(root: string): Catalog {
  const rel = (p: string) => relative(root, p).replace(/\\/g, '/');
  const files: Record<string, JsonObject> = {};
  for (const dir of ['tokens', 'themes', 'resolvers']) for (const f of walk(join(root, dir)).sort()) if (f.endsWith('.json')) files[rel(f)] = read(f);
  const brands: Catalog['brands'] = {};
  for (const [path, doc] of Object.entries(files)) {
    const meta = (doc.$extensions as JsonObject | undefined)?.['org.gi.design'] as JsonObject | undefined;
    if (meta?.layer === 'brand-ref') brands[String(meta.brand)] = { path, status: meta.status as 'provisional' | 'fixture' | 'approved' };
  }
  const pkg = read(join(root, 'packages/tokens/package.json'));
  return {
    tokenVersion: String(pkg.version),
    tokenContractMajor: 1,
    profileVersion: 'gi-conventions-1',
    engineRange: '>=0.1.0 <0.2.0',
    resolverPath: 'resolvers/gi.resolver.json',
    files,
    contracts: {
      ownership: read(join(root, 'contracts/ownership.json')) as never,
      conventions: read(join(root, 'contracts/gi-conventions.json')) as never,
      contrastPairs: read(join(root, 'contracts/contrast-pairs.json')) as never,
      themeSpecSchema: read(join(root, 'contracts/schemas/theme-spec.schema.json')),
      themeManifestSchema: read(join(root, 'contracts/schemas/theme-manifest.schema.json')),
    },
    brands,
  };
}

/** The catalog packed into this package's dist by scripts/pack-catalog.mjs. */
export function loadBundledCatalog(): Catalog {
  return read(join(dirname(fileURLToPath(import.meta.url)), 'catalog.json')) as unknown as Catalog;
}

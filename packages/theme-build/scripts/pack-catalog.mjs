// Packs the repository catalog (tokens, themes, resolver, contracts) into dist/catalog.json for consumers
// that compile tenant revisions (packages/branding). Deterministic: keys sorted, no timestamps.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stableStringify } from '@gi/dtcg';
import { loadCatalogFromRepo } from '../dist/catalog-node.js';

const here = dirname(fileURLToPath(import.meta.url));
const catalog = loadCatalogFromRepo(join(here, '..', '..', '..'));
writeFileSync(join(here, '..', 'dist', 'catalog.json'), stableStringify(catalog));
console.log(`catalog.json: ${Object.keys(catalog.files).length} documents, brands ${Object.keys(catalog.brands).join(', ')}`);

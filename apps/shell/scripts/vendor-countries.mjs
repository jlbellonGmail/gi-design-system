#!/usr/bin/env node
// Copies the domain modules of the Countries screen from a commit of GI-COMMON-REFERENCE into apps/shell/vendor, with
// their hashes. It only reads that repository. The build and the tests refuse a copy that no longer matches.
//   node apps/shell/scripts/vendor-countries.mjs [--repo ../gi-common-reference] [--commit <rev>]   (refresh)
//   node apps/shell/scripts/vendor-countries.mjs --check
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(app, 'vendor', 'gi-common-reference');
export const FILES = ['countries/contract.ts', 'countries/source.ts', 'countries/columns.ts', 'countries/search.ts', 'countries/table.ts', 'i18n.ts'];
// Line endings are not content: a checkout may rewrite them.
const sha = (text) => createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex');

export function checkVendor() {
  const provenance = JSON.parse(readFileSync(join(dir, 'PROVENANCE.json'), 'utf8'));
  const bad = FILES.filter((f) => provenance.files[f] !== sha(readFileSync(join(dir, f), 'utf8')));
  if (bad.length) throw new Error(`vendor/gi-common-reference no coincide con PROVENANCE.json: ${bad.join(', ')}`);
  return provenance;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
  if (!process.argv.includes('--check')) {
    const repo = resolve(arg('--repo', join(app, '..', '..', '..', 'gi-common-reference')));
    const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 10_000_000 });
    const commit = git('rev-parse', arg('--commit', 'HEAD')).trim();
    const files = {};
    for (const f of FILES) {
      const text = git('show', `${commit}:web/src/${f}`);
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
      files[f] = sha(text);
    }
    writeFileSync(join(dir, 'PROVENANCE.json'), `${JSON.stringify({ repository: 'jlbellonGmail/gi-common-reference', commit, path: 'web/src', note: 'Copia sin cambios de los módulos de dominio de la pantalla de Países. No editar aquí: actualizar con npm run vendor:countries.', files }, null, 2)}\n`);
  }
  console.log(`vendor/gi-common-reference: ${FILES.length} archivos de ${checkVendor().commit.slice(0, 12)}`);
}

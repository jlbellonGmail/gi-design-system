// Browser bundle (ESM, minified) and size budget check: engine ≤ 8 KiB gzip (DESIGN-03 §10).
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(here, 'dist/browser/gi-theme-engine.min.js');
await build({ entryPoints: [join(here, 'src/index.ts')], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile, legalComments: 'none' });
const bytes = readFileSync(outfile);
const gz = gzipSync(bytes, { level: 9 }).length;
const report = { file: 'dist/browser/gi-theme-engine.min.js', bytes: bytes.length, gzipBytes: gz, budgetGzipBytes: 8192, pass: gz <= 8192 };
writeFileSync(join(here, 'dist/browser/size.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`theme-engine browser bundle: ${bytes.length} B, ${gz} B gzip (budget 8192) ${report.pass ? 'PASS' : 'FAIL'}`);
if (!report.pass) process.exit(1);

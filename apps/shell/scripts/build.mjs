#!/usr/bin/env node
// Builds the GI Shell from the INSTALLED packages (npm pack tarballs under apps/shell/node_modules), never from
// workspace sources, and from the verified copy of the Countries modules.
//   node apps/shell/scripts/build.mjs [--skip-pack]     (requires `npm run build` first)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepareFonts } from '../../../scripts/web/fonts.mjs';
import { checkVendor } from './vendor-countries.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(app, '..', '..');
const dist = join(app, 'dist');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
const PACKAGES = ['tokens', 'theme-engine', 'components', 'shell'];

const provenance = checkVendor();
const nm = join(app, 'node_modules');
if (!process.argv.includes('--skip-pack')) {
  const packs = join(repo, '.packs', 'shell');
  rmSync(packs, { recursive: true, force: true });
  mkdirSync(packs, { recursive: true });
  for (const p of PACKAGES) run(npm, ['pack', '--silent', '--pack-destination', packs], join(repo, 'packages', p));
  rmSync(join(nm, '@gi'), { recursive: true, force: true });
  run(npm, ['install', '--no-audit', '--no-fund', '--no-package-lock', '--silent'], app);
}
for (const p of PACKAGES) {
  const dir = join(nm, '@gi', p);
  if (!existsSync(dir) || lstatSync(dir).isSymbolicLink()) throw new Error(`@gi/${p} must be an installed package, not a link`);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'assets'), { recursive: true });
const { build } = await import(pathToFileURL(join(repo, 'node_modules', 'esbuild', 'lib', 'main.js')).href);
await build({
  entryPoints: { main: join(app, 'src', 'main.ts') }, bundle: true, splitting: true, minify: true, format: 'esm', target: 'es2022',
  outdir: join(dist, 'assets'), chunkNames: '[name]-[hash]', nodePaths: [nm], loader: { '.svg': 'text' }, legalComments: 'none',
});
cpSync(join(app, 'src', 'index.html'), join(dist, 'index.html'));
cpSync(join(app, 'src', 'shell.css'), join(dist, 'assets', 'shell.css'));
cpSync(join(app, 'src', 'modules', 'countries.css'), join(dist, 'assets', 'countries.css'));
cpSync(join(nm, '@gi/components/dist/components.css'), join(dist, 'assets/components.css'));
// Only the GI brand is public: tenant brands are served by the Shell server to their own session.
const index = JSON.parse(readFileSync(join(nm, '@gi/tokens/dist/themes/index.json'), 'utf8'));
const giDir = dirname(index.gi.manifest.replace(/^themes\//, ''));
mkdirSync(join(dist, 'themes'), { recursive: true });
cpSync(join(nm, '@gi/tokens/dist/themes', giDir), join(dist, 'themes', giDir), { recursive: true });
cpSync(join(nm, '@gi/tokens/dist/themes', giDir, 'manifest.json'), join(dist, 'themes', 'gi', 'manifest.json'));
prepareFonts(nm, dist, 'GI Shell web.');
const installed = Object.fromEntries(PACKAGES.map((p) => [`@gi/${p}`, JSON.parse(readFileSync(join(nm, '@gi', p, 'package.json'), 'utf8')).version]));
writeFileSync(join(dist, 'build-info.json'), `${JSON.stringify({ installed, countries: { commit: provenance.commit }, fonts: readdirSync(join(dist, 'fonts')).length }, null, 2)}\n`);
console.log(`GI Shell built from installed packages ${JSON.stringify(installed)}; Countries ${provenance.commit.slice(0, 12)}`);

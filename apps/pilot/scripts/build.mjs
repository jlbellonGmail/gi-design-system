#!/usr/bin/env node
// Builds the pilot consumer from the INSTALLED packages (npm pack tarballs under apps/pilot/node_modules),
// never from workspace sources: this is the "consume the real package" check of E4 and G09.
//   node apps/pilot/scripts/build.mjs [--skip-pack]
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(app, '..', '..');
const dist = join(app, 'dist');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

if (!process.argv.includes('--skip-pack')) {
  const packs = join(repo, '.packs');
  rmSync(packs, { recursive: true, force: true });
  mkdirSync(packs);
  for (const p of ['tokens', 'theme-engine', 'components']) run(npm, ['pack', '--silent', '--pack-destination', packs], join(repo, 'packages', p));
  rmSync(join(app, 'node_modules', '@gi'), { recursive: true, force: true });
  run(npm, ['install', '--no-audit', '--no-fund', '--no-package-lock', '--silent'], app);
}
const nm = join(app, 'node_modules');
for (const p of ['tokens', 'theme-engine', 'components']) {
  const dir = join(nm, '@gi', p);
  if (!existsSync(dir) || lstatSync(dir).isSymbolicLink()) throw new Error(`@gi/${p} must be an installed package, not a link`);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'assets'), { recursive: true });
const { build } = await import(pathToFileURL(join(repo, 'node_modules', 'esbuild', 'lib', 'main.js')).href);
await build({
  entryPoints: { main: join(app, 'src', 'main.ts'), branding: join(app, 'src', 'branding-admin.ts') },
  bundle: true, minify: true, format: 'esm', target: 'es2022', outdir: join(dist, 'assets'), nodePaths: [nm], legalComments: 'none',
});
for (const f of ['index.html', 'branding.html', 'app.css']) cpSync(join(app, 'src', f), join(dist, f.endsWith('.css') ? `assets/${f}` : f));
cpSync(join(nm, '@gi/components/dist/components.css'), join(dist, 'assets/components.css'));
cpSync(join(nm, '@gi/tokens/dist/themes'), join(dist, 'themes'), { recursive: true });

// Fonts (OFL-1.1): only the faces used, woff2 only, concatenated into one stylesheet. UI font preloaded in index.html.
const FONTS = [
  ['@fontsource-variable/inter', ['index.css']],
  ['@fontsource-variable/geist', ['index.css']],
  ['@fontsource/noto-sans-arabic', ['400.css', '500.css', '600.css']],
  ['@fontsource/noto-sans-hebrew', ['400.css', '500.css', '600.css']],
  ['@fontsource/noto-sans-jp', ['400.css', '500.css', '600.css']],
];
let fontCss = '/* Fuentes OFL-1.1 servidas localmente (fontsource). Ver NOTICE. */\n';
for (const [pkg, files] of FONTS) {
  const short = pkg.split('/')[1];
  for (const f of files) {
    const css = readFileSync(join(nm, pkg, f), 'utf8').replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '');
    for (const m of css.matchAll(/url\(\.\/files\/([^)]+\.woff2)\)/g)) {
      mkdirSync(join(dist, 'fonts', short), { recursive: true });
      cpSync(join(nm, pkg, 'files', m[1]), join(dist, 'fonts', short, m[1]));
    }
    fontCss += css.replace(/url\(\.\/files\//g, `url(./${short}/`);
  }
}
writeFileSync(join(dist, 'fonts', 'fonts.css'), fontCss);
const notice = FONTS.map(([p]) => `${p}@${JSON.parse(readFileSync(join(nm, p, 'package.json'), 'utf8')).version} — OFL-1.1`).concat(`lucide-static@${JSON.parse(readFileSync(join(nm, 'lucide-static/package.json'), 'utf8')).version} — ISC`);
// Third-party notices: the full license text and copyright of every distributed font and icon package (OFL-1.1 §2, ISC).
mkdirSync(join(dist, 'licenses'), { recursive: true });
for (const p of [...FONTS.map(([name]) => name), 'lucide-static']) {
  const file = readdirSync(join(nm, p)).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  if (!file) throw new Error(`${p}: no license file to distribute`);
  cpSync(join(nm, p, file), join(dist, 'licenses', `${p.replace('/', '__')}.LICENSE.txt`));
}
writeFileSync(join(dist, 'NOTICE.txt'), `Piloto GI — datos ficticios.\nTerceros distribuidos (texto completo de cada licencia en licenses/):\n${notice.join('\n')}\n`);
const installed = Object.fromEntries(['tokens', 'theme-engine', 'components'].map((p) => [`@gi/${p}`, JSON.parse(readFileSync(join(nm, '@gi', p, 'package.json'), 'utf8')).version]));
writeFileSync(join(dist, 'build-info.json'), `${JSON.stringify({ installed, fonts: readdirSync(join(dist, 'fonts')).length }, null, 2)}\n`);
console.log(`pilot built from installed packages ${JSON.stringify(installed)}`);

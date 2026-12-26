// The approved fonts (OFL-1.1) and icon license, prepared once for every web bundle of this repository: only the
// faces used, woff2 only, concatenated into one stylesheet, with the full license text of each distributed package.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FONTS = [
  ['@fontsource-variable/inter', ['index.css']],
  ['@fontsource-variable/geist', ['index.css']],
  ['@fontsource/noto-sans-arabic', ['400.css', '500.css', '600.css']],
  ['@fontsource/noto-sans-hebrew', ['400.css', '500.css', '600.css']],
  ['@fontsource/noto-sans-jp', ['400.css', '500.css', '600.css']],
];

/** Writes dist/fonts, dist/licenses and dist/NOTICE.txt from the packages installed under `nodeModules`. */
export function prepareFonts(nodeModules, dist, title) {
  let fontCss = '/* Fuentes OFL-1.1 servidas localmente (fontsource). Ver NOTICE. */\n';
  for (const [pkg, files] of FONTS) {
    const short = pkg.split('/')[1];
    for (const f of files) {
      const css = readFileSync(join(nodeModules, pkg, f), 'utf8').replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '');
      for (const m of css.matchAll(/url\(\.\/files\/([^)]+\.woff2)\)/g)) {
        mkdirSync(join(dist, 'fonts', short), { recursive: true });
        cpSync(join(nodeModules, pkg, 'files', m[1]), join(dist, 'fonts', short, m[1]));
      }
      fontCss += css.replace(/url\(\.\/files\//g, `url(./${short}/`);
    }
  }
  writeFileSync(join(dist, 'fonts', 'fonts.css'), fontCss);
  const version = (p) => JSON.parse(readFileSync(join(nodeModules, p, 'package.json'), 'utf8')).version;
  const notice = FONTS.map(([p]) => `${p}@${version(p)} — OFL-1.1`).concat(`lucide-static@${version('lucide-static')} — ISC`);
  // Third-party notices: the full license text and copyright of every distributed font and icon package (OFL-1.1 §2, ISC).
  mkdirSync(join(dist, 'licenses'), { recursive: true });
  for (const p of [...FONTS.map(([name]) => name), 'lucide-static']) {
    const file = readdirSync(join(nodeModules, p)).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
    if (!file) throw new Error(`${p}: no license file to distribute`);
    cpSync(join(nodeModules, p, file), join(dist, 'licenses', `${p.replace('/', '__')}.LICENSE.txt`));
  }
  writeFileSync(join(dist, 'NOTICE.txt'), `${title}\nTerceros distribuidos (texto completo de cada licencia en licenses/):\n${notice.join('\n')}\n`);
}

#!/usr/bin/env node
// Packs the web packages a GI module installs (@gi/tokens, @gi/theme-engine, @gi/components) as npm tarballs, with
// SHA256SUMS and a provenance record (commit, clean tree, versions). This is the "installed artifact" a consumer
// vendors and verifies until a registry or tagged release exists; nothing is published.
//   node scripts/release/pack-consumer.mjs --out <dir>      (builds first; refuses to overwrite a non-artifact dir)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { root } from '../supabase/status.mjs';

const PACKAGES = ['tokens', 'theme-engine', 'components'];
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();

export function packConsumer(out) {
  if (existsSync(out) && readdirSync(out).some((f) => !/^(gi-[a-z-]+-\d+\.\d+\.\d+\.tgz|SHA256SUMS|provenance\.json)$/.test(f))) throw new Error(`${out} has other files; refusing to overwrite`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  execFileSync(npm, ['run', 'build', '--silent'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  for (const p of PACKAGES) execFileSync(npm, ['pack', '--silent', '--pack-destination', out], { cwd: join(root, 'packages', p), stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
  const files = readdirSync(out).filter((f) => f.endsWith('.tgz')).sort();
  const sums = files.map((f) => `${createHash('sha256').update(readFileSync(join(out, f))).digest('hex')}  ${f}`);
  writeFileSync(join(out, 'SHA256SUMS'), `${sums.join('\n')}\n`);
  const versions = Object.fromEntries(PACKAGES.map((p) => [`@gi/${p}`, JSON.parse(readFileSync(join(root, 'packages', p, 'package.json'), 'utf8')).version]));
  const provenance = { repository: 'jlbellonGmail/gi-design-system', commit: git('rev-parse', 'HEAD'), cleanTree: git('status', '--porcelain') === '', packages: versions, node: process.version, note: 'Artefacto instalable sin registro ni release publicada; verificar con SHA256SUMS.' };
  writeFileSync(join(out, 'provenance.json'), `${JSON.stringify(provenance, null, 2)}\n`);
  return { files, provenance };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const i = process.argv.indexOf('--out');
  if (i < 0) { console.error('usage: node scripts/release/pack-consumer.mjs --out <dir>'); process.exit(2); }
  const { files, provenance } = packConsumer(resolve(process.argv[i + 1]));
  console.log(`${files.join(', ')} — commit ${provenance.commit.slice(0, 12)}${provenance.cleanTree ? '' : ' (árbol con cambios sin commit)'}`);
}

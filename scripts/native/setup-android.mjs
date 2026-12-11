#!/usr/bin/env node
// Downloads Gradle 8.11.1 (Apache-2.0) into ~/.cache/gi-toolchains, verified against the sha256 that
// services.gradle.org publishes. Temurin 21 and the Android SDK (platform 35, build-tools, emulator, a system image
// and an AVD) are installed with their own free installers; see docs/ROADMAP.md (E3, Android).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const V = '8.11.1';
const dir = join(homedir(), '.cache/gi-toolchains');
const zip = join(dir, `gradle-${V}-bin.zip`);
const home = join(dir, `gradle-${V}-x`);
mkdirSync(dir, { recursive: true });
if (!existsSync(join(home, `gradle-${V}`, 'bin'))) {
  const url = `https://services.gradle.org/distributions/gradle-${V}-bin.zip`;
  const expected = (await (await fetch(`${url}.sha256`)).text()).trim();
  if (!existsSync(zip)) writeFileSync(zip, Buffer.from(await (await fetch(url)).arrayBuffer()));
  const actual = createHash('sha256').update(readFileSync(zip)).digest('hex');
  if (actual !== expected) throw new Error(`gradle-${V}-bin.zip sha256 ${actual} != published ${expected}`);
  mkdirSync(home, { recursive: true });
  execFileSync(process.platform === 'win32' ? 'tar' : 'unzip', process.platform === 'win32' ? ['-xf', zip, '-C', home] : ['-q', zip, '-d', home]);
}
console.log(`Gradle ${V}: ${join(home, `gradle-${V}`)}`);

#!/usr/bin/env node
// Copies the generated Swift tokens into apps/ios/Sources/GiTokens (SwiftPM targets cannot point outside the
// package). The copy is not versioned and is overwritten on every run; the generated files remain the source.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const to = join(root, 'apps/ios/Sources/GiTokens');
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(join(root, 'packages/tokens/dist/native/ios'), to, { recursive: true });
console.log(`generated Swift tokens copied to ${to}`);

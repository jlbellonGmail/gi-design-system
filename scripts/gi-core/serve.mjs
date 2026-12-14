#!/usr/bin/env node
// Dev server with the branding API on a GI core target (memberships from core, schema gi_branding):
//   node scripts/gi-core/serve.mjs --target local | gi-dev [--port 4173]
// Brand administration: /pilot/branding.html. Test users: scripts/gi-core/test-tenants.mjs (passwords in the target's
// secret folder). The API connects as the restricted role gi_branding_api; the secret key is never used here.
import { fork } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../supabase/status.mjs';
import { brandingApiEnv, parseTarget } from './target.mjs';

// The API runs the compiled @gi/branding: a build older than its sources would run outdated code (for example, the
// role it switches to), so it is refused with the command that fixes it.
const src = join(root, 'packages/branding/src');
const built = join(root, 'packages/branding/dist/index.js');
const newest = Math.max(...readdirSync(src).filter((f) => f.endsWith('.ts')).map((f) => statSync(join(src, f)).mtimeMs));
if (!existsSync(built) || statSync(built).mtimeMs < newest) {
  console.error('packages/branding/dist falta o es anterior a sus fuentes: ejecutá `npm run build` en el Design System');
  process.exit(2);
}

const target = parseTarget(process.argv);
const i = process.argv.indexOf('--port');
const port = i > 0 ? process.argv[i + 1] : process.env.PORT ?? '4173';
const env = brandingApiEnv(target);
console.log(`branding API: Supabase ${target} (esquema ${env.GI_BRANDING_SCHEMA}, membresías de core, rol gi_branding_api → ${env.GI_BRANDING_DB_ROLE})`);
const child = fork(join(root, 'scripts/dev-server.mjs'), ['--port', String(port)], { env: { ...process.env, ...env }, stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill());
child.on('exit', (code) => process.exit(code ?? 0));

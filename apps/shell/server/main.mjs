#!/usr/bin/env node
// Runs the GI Shell server on 127.0.0.1.
//   node apps/shell/server/main.mjs [--port 4200]
// GI_SHELL_IDENTITY   fixtures (default) | branding      GI_SHELL_BRANDING_URL  branding service (branding only)
// GI_SHELL_REFERENCE  fixtures (default) | http          GI_SHELL_REFERENCE_URL Reference API (http only)
// GI_SHELL_IDLE_SECONDS (1800)   GI_SHELL_SECURE_COOKIES=1 behind HTTPS   GI_SHELL_ALLOWED_HOSTS=a.example,b.example
// Fixtures: users are fictitious; their password is GI_SHELL_FIXTURE_PASSWORD or a random one written to
// .cache/shell/demo-users.json (never printed).
// GI_SHELL_SUPERADMINS=a@x,b@y  who may switch modules (branding: nobody unless listed; fixtures: the example one)
// GI_SHELL_MODULES_STATE  file with module switches and audit (.cache/shell-state/modules-<identity>.json), or :memory:
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createShellServer } from './app.mjs';
import { createFileStore, createMemoryStore } from './module-store.mjs';
import { createModuleService } from './modules.mjs';
import { FIXTURE_SUPERADMIN, FIXTURE_USERS, brandingProvider, fixturesProvider } from './providers.mjs';
import { fixturesReference, httpReference } from './reference.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(app, '..', '..');
const env = process.env;
const i = process.argv.indexOf('--port');
const port = Number(i > 0 ? process.argv[i + 1] : env.PORT ?? 4200);
const distDir = join(app, 'dist');
if (!existsSync(join(distDir, 'index.html'))) { console.error('falta el build del Shell: npm run build && npm run build:shell'); process.exit(1); }

let provider;
if (env.GI_SHELL_IDENTITY === 'branding') provider = brandingProvider({ url: env.GI_SHELL_BRANDING_URL ?? 'http://127.0.0.1:4174' });
else {
  provider = fixturesProvider({ themesDir: join(repo, 'packages/tokens/dist/themes'), password: env.GI_SHELL_FIXTURE_PASSWORD || undefined });
  const file = join(repo, '.cache', 'shell', 'demo-users.json');
  // Only a generated password is written: a given one is already known, and must not replace a running demo's file.
  if (!env.GI_SHELL_FIXTURE_PASSWORD) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ notice: 'Usuarios ficticios de la demo; se regeneran en cada inicio.', password: provider.password, users: FIXTURE_USERS }, null, 2)}\n`, { mode: 0o600 });
  }
}
const reference = env.GI_SHELL_REFERENCE === 'http' ? httpReference({ url: env.GI_SHELL_REFERENCE_URL ?? 'http://127.0.0.1:55480' }) : fixturesReference();
// With example tenants, one starts without modules so that state can be seen.
const switches = provider.kind === 'fixtures' ? { tenants: { 'fixture-empty': { countries: false } } } : {};
const stateFile = env.GI_SHELL_MODULES_STATE || join(repo, '.cache', 'shell-state', `modules-${provider.kind}.json`);
const modules = createModuleService({ store: stateFile === ':memory:' ? createMemoryStore({ switches }) : createFileStore(stateFile, { switches }) });
for (const r of modules.catalog.rejected) console.error(`[gi-shell] módulo excluido del catálogo: ${r.id} (${r.reason})`);
const superadmins = (env.GI_SHELL_SUPERADMINS ?? (provider.kind === 'fixtures' ? FIXTURE_SUPERADMIN : '')).split(',');

const server = createShellServer({
  provider, reference, distDir, modules, superadmins,
  sessionOptions: { idleSeconds: Number(env.GI_SHELL_IDLE_SECONDS || 1800) },
  secureCookies: env.GI_SHELL_SECURE_COOKIES === '1',
  allowedHosts: (env.GI_SHELL_ALLOWED_HOSTS ?? '').split(',').filter(Boolean),
});
server.listen(port, '127.0.0.1', () => console.log(`GI Shell: http://127.0.0.1:${server.address().port}/  (identidad ${provider.kind}, referencia ${reference.kind})`));

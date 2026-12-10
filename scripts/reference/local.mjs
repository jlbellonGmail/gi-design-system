#!/usr/bin/env node
// Runs GI-COMMON-REFERENCE locally as an independent service, the way its own runbook (docs/operacion.md) says,
// so the pilot consumes its public HTTP API like any other consumer. This repository never reads its database,
// never copies its catalogs and never writes to its repository: it only drives its CLI and API from its checkout.
//   node scripts/reference/local.mjs up      Postgres (own container) → roles → alembic → PREP release → API (foreground)
//   node scripts/reference/local.mjs down    removes the container and its data
// Paths (defaults are the sibling checkouts): GI_REFERENCE_REPO, GI_REFERENCE_PREP_CATALOGS. API: 127.0.0.1:55480.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { root } from '../supabase/status.mjs';

const REPO = resolve(process.env.GI_REFERENCE_REPO ?? join(root, '..', 'gi-common-reference'));
const CATALOGS = resolve(process.env.GI_REFERENCE_PREP_CATALOGS ?? join(root, '..', 'gi-common-reference-prep', 'catalogs'));
const CONTAINER = 'gi-design-system-reference-pg';
const PG_PORT = 55432;
export const REFERENCE_API = 'http://127.0.0.1:55480';
const state = join(root, '.cache', 'reference');
const python = join(REPO, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(' ')}… exit ${r.status}: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-5).join('\n')}`);
  return r.stdout;
};
const psql = (sql) => run('docker', ['exec', '-i', CONTAINER, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'reference', '-q'], { input: sql });
const url = (user, pass) => `postgresql://${user}:${pass}@127.0.0.1:${PG_PORT}/reference`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function referenceHealthy() {
  try { return (await fetch(`${REFERENCE_API}/v1/locales`, { signal: AbortSignal.timeout(2000) })).ok; } catch { return false; }
}

async function up() {
  if (!existsSync(python)) throw new Error(`GI-COMMON-REFERENCE venv not found at ${python} (see its docs/desarrollo.md)`);
  if (!existsSync(join(CATALOGS, 'index.json'))) throw new Error(`PREP release not found at ${CATALOGS}`);
  mkdirSync(state, { recursive: true });
  const secretsFile = join(state, 'secrets.json');
  const secrets = existsSync(secretsFile) ? JSON.parse(readFileSync(secretsFile, 'utf8')) : { postgres: randomBytes(18).toString('base64url'), reader: randomBytes(18).toString('base64url'), loader: randomBytes(18).toString('base64url') };
  writeFileSync(secretsFile, JSON.stringify(secrets));
  const exists = spawnSync('docker', ['inspect', CONTAINER], { encoding: 'utf8' }).status === 0;
  if (!exists) {
    run('docker', ['run', '-d', '--name', CONTAINER, '-e', `POSTGRES_PASSWORD=${secrets.postgres}`, '-e', 'POSTGRES_DB=reference', '-p', `127.0.0.1:${PG_PORT}:5432`, 'postgres:16-alpine']);
  } else run('docker', ['start', CONTAINER]);
  for (let i = 0; spawnSync('docker', ['exec', CONTAINER, 'pg_isready', '-U', 'postgres', '-d', 'reference']).status !== 0; i++) { if (i > 60) throw new Error('reference Postgres did not start'); await sleep(1000); }
  // Runbook §1: roles first, then §2: migrations as the schema owner (here the container's administrator).
  psql(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'reference_reader') then create role reference_reader login password '${secrets.reader}'; end if;
    if not exists (select 1 from pg_roles where rolname = 'reference_loader') then create role reference_loader login password '${secrets.loader}'; end if;
  end $$;`);
  run(python, ['-m', 'alembic', 'upgrade', 'head'], { cwd: REPO, env: { ...process.env, REFERENCE_MIGRATION_DATABASE_URL: url('postgres', secrets.postgres) } });
  // Runbook §13: the complete PREP release, verified by sha256 against its index; idempotent (NO-OP when loaded).
  const inc = run(python, ['-m', 'gi_common_reference.release.cli', 'incorporate', CATALOGS], { cwd: REPO, env: { ...process.env, REFERENCE_DATABASE_URL: url('reference_loader', secrets.loader) } });
  return { secrets, incorporate: inc.trim().split('\n').slice(-7).join('\n') };
}

/** Runbook §3: the read-only API with the reader role, in the foreground (Ctrl+C stops it), like a dev server. */
function serve(secrets) {
  const api = spawn(python, ['-m', 'uvicorn', '--factory', 'gi_common_reference.app:app_from_environment', '--host', '127.0.0.1', '--port', '55480'], { cwd: REPO, env: { ...process.env, REFERENCE_READER_DATABASE_URL: url('reference_reader', secrets.reader) }, stdio: 'inherit', windowsHide: true });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => api.kill());
  api.on('exit', (code) => process.exit(code ?? 0));
}

function down() {
  spawnSync('docker', ['rm', '-f', CONTAINER], { encoding: 'utf8' });
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const cmd = process.argv[2];
  if (cmd === 'up') {
    if (await referenceHealthy()) { console.log(`GI-COMMON-REFERENCE API already up: ${REFERENCE_API}`); process.exit(0); }
    const r = await up();
    console.log(r.incorporate);
    console.log(`GI-COMMON-REFERENCE API: ${REFERENCE_API} (Ctrl+C la detiene; \`npm run reference:down\` borra su base local)`);
    serve(r.secrets);
  }
  else if (cmd === 'down') { down(); console.log('reference stopped'); }
  else if (cmd === 'status') console.log((await referenceHealthy()) ? `up ${REFERENCE_API}` : 'down');
  else { console.error('usage: node scripts/reference/local.mjs up|down|status'); process.exit(2); }
}

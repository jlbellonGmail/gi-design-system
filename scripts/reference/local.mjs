#!/usr/bin/env node
// Runs GI-COMMON-REFERENCE locally as an independent service, the way its own runbook (docs/operacion.md) says,
// so the pilot consumes its public HTTP API like any other consumer. This repository never reads its database,
// never copies its catalogs and never writes to its repository: it only drives its CLI and API from its checkout.
//   node scripts/reference/local.mjs up [--ttl <min>]  Postgres (own container) → roles → alembic → PREP release → API
//        (foreground). Bounded lifetime: it stops by itself after --ttl minutes (default 240; 0 = until Ctrl+C), and
//        whenever the API ends (Ctrl+C, TTL or crash) the container is stopped too, so nothing outlives the session.
//   node scripts/reference/local.mjs down    stops an API left orphaned (a hard-killed parent on Windows does not run
//        signal handlers, so its child survives) and removes the container and its data
//   node scripts/reference/local.mjs stop    stops the API and the container, keeping its data (the next `up` reuses it)
//   node scripts/reference/local.mjs status  API, its pid and expiry, and the container state
// Paths: GI_REFERENCE_REPO, GI_REFERENCE_PREP_CATALOGS. Defaults are the checkouts next to this repository's main
// checkout (also when this runs from a git worktree, which lives elsewhere). API: 127.0.0.1:55480.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { root } from '../supabase/status.mjs';

/** Folder that holds the sibling checkouts: the parent of the main checkout, found through git's common dir. */
export function siblingsDir() {
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' });
  const common = r.status === 0 ? r.stdout.trim() : '';
  return dirname(common && basename(common) === '.git' ? dirname(common) : root);
}
/** The command line of a live process, or '' when there is none (used so a recycled pid is never killed). */
export function commandLine(pid) {
  if (process.platform === 'win32') {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true });
    return (r.stdout ?? '').trim();
  }
  try { return readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ').trim(); } catch {}
  return (spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '').trim();
}
/** The pid file's API only if it still is the Reference API (a stale pid may have been reused by another process). */
const isReferenceApi = (pid) => Boolean(pid) && commandLine(pid).includes('gi_common_reference.app:app_from_environment');
const REPO = resolve(process.env.GI_REFERENCE_REPO ?? join(siblingsDir(), 'gi-common-reference'));
const CATALOGS = resolve(process.env.GI_REFERENCE_PREP_CATALOGS ?? join(siblingsDir(), 'gi-common-reference-prep', 'catalogs'));
export const CONTAINER = 'gi-design-system-reference-pg';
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
  // Over TCP: on first start the image runs a socket-only init server and shuts it down; only the final server listens on TCP.
  for (let i = 0; spawnSync('docker', ['exec', CONTAINER, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'reference']).status !== 0; i++) { if (i > 60) throw new Error('reference Postgres did not start'); await sleep(1000); }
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

const pidFile = join(state, 'api.json');
const killTree = (pid) => (process.platform === 'win32' ? spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' }) : (() => { try { process.kill(pid, 'SIGTERM'); } catch {} })());

/** Runbook §3: the read-only API with the reader role, in the foreground (Ctrl+C stops it), like a dev server. */
function serve(secrets, ttlMinutes) {
  const api = spawn(python, ['-m', 'uvicorn', '--factory', 'gi_common_reference.app:app_from_environment', '--host', '127.0.0.1', '--port', '55480'], { cwd: REPO, env: { ...process.env, REFERENCE_READER_DATABASE_URL: url('reference_reader', secrets.reader) }, stdio: 'inherit', windowsHide: true });
  const expiresAt = ttlMinutes > 0 ? new Date(Date.now() + ttlMinutes * 60_000).toISOString() : null;
  writeFileSync(pidFile, JSON.stringify({ api: api.pid, parent: process.pid, expiresAt }));
  let stopping = false;
  const stop = (why) => { if (stopping) return; stopping = true; console.log(`GI-COMMON-REFERENCE: ${why}; stopping the API`); killTree(api.pid); };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => stop(sig));
  if (expiresAt) setTimeout(() => stop(`TTL of ${ttlMinutes} min reached`), ttlMinutes * 60_000).unref();
  api.on('exit', (code) => {
    // `stop`/`down` from another terminal remove the pid file before ending the API: an ordered stop, not a failure.
    const ordered = stopping || !existsSync(pidFile);
    if (!stopping && ordered) console.log('GI-COMMON-REFERENCE: stopped by `stop`/`down`');
    // The container goes with the API; its data stays for a fast next `up` (`down` removes it).
    spawnSync('docker', ['stop', CONTAINER], { encoding: 'utf8' });
    rmSync(pidFile, { force: true });
    process.exit(ordered ? 0 : (code ?? 0));
  });
}

/** Stops the API (only a process whose command line is the Reference API, so a reused pid is never killed) and the container, keeping its data. */
export async function stopReference() {
  const rec = existsSync(pidFile) ? JSON.parse(readFileSync(pidFile, 'utf8')) : undefined;
  rmSync(pidFile, { force: true }); // first: tells the `up` process that this is an ordered stop
  if (rec?.api && isReferenceApi(rec.api)) killTree(rec.api);
  const running = (spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', CONTAINER], { encoding: 'utf8' }).stdout ?? '').trim() === 'true';
  if (running) run('docker', ['stop', CONTAINER]);
  return { container: running ? 'stopped' : 'not running' };
}

async function down() {
  const rec = existsSync(pidFile) ? JSON.parse(readFileSync(pidFile, 'utf8')) : undefined;
  // A stale pid file must never kill an unrelated process that reused the pid: the command line decides, not
  // /health, which a loopback stall can delay past its timeout and leave the API orphaned.
  rmSync(pidFile, { force: true });
  if (rec?.api && isReferenceApi(rec.api)) killTree(rec.api);
  spawnSync('docker', ['rm', '-f', CONTAINER], { encoding: 'utf8' });
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const cmd = process.argv[2];
  if (cmd === 'up') {
    const i = process.argv.indexOf('--ttl');
    const ttl = i > 0 ? Number(process.argv[i + 1]) : 240;
    if (!Number.isFinite(ttl) || ttl < 0) { console.error('--ttl takes minutes (0 = no limit)'); process.exit(2); }
    if (await referenceHealthy()) { console.log(`GI-COMMON-REFERENCE API already up: ${REFERENCE_API} (\`npm run reference:down\` stops it)`); process.exit(0); }
    const r = await up();
    console.log(r.incorporate);
    console.log(`GI-COMMON-REFERENCE API: ${REFERENCE_API} — ${ttl > 0 ? `stops by itself in ${ttl} min, ` : ''}Ctrl+C stops it; \`npm run reference:down\` removes its local database`);
    serve(r.secrets, ttl);
  }
  else if (cmd === 'down') { await down(); console.log('reference stopped'); }
  else if (cmd === 'stop') { const r = await stopReference(); console.log(`reference stopped; container ${r.container}, data kept`); }
  else if (cmd === 'status') {
    const rec = existsSync(pidFile) ? JSON.parse(readFileSync(pidFile, 'utf8')) : undefined;
    const container = (spawnSync('docker', ['inspect', '-f', '{{.State.Status}}', CONTAINER], { encoding: 'utf8' }).stdout ?? '').trim() || 'absent';
    const healthy = await referenceHealthy();
    console.log(`${healthy ? `up ${REFERENCE_API}` : 'down'}${rec ? ` · api pid ${rec.api} · expires ${rec.expiresAt ?? 'never'}` : ''} · container ${container}`);
    // A force-killed `up` runs no handler: its container keeps running without an API. Say so and how to clean up.
    if (!healthy && (container === 'running' || rec)) console.log('leftover from an interrupted `up`: run `npm run reference:down`');
  }
  else { console.error('usage: node scripts/reference/local.mjs up [--ttl <min>] | stop | down | status'); process.exit(2); }
}

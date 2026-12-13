#!/usr/bin/env node
// Joint demo of the DESIGN-03 web closure: the Countries screen of GI-COMMON-REFERENCE (first real consumer) with the
// real catalog and the tenant brand published in the GI branding service. One command starts it, another stops it:
//   npm run demo:countries [-- --web <path>] [--target gi-dev|local] [--port 4180]
//       starts in the background whatever is not already running and returns when the screen answers:
//       1. GI-COMMON-REFERENCE API on 127.0.0.1:55480 (scripts/reference/local.mjs up: its own Postgres container with
//          the PREP release; reused when it already answers);
//       2. branding API on 127.0.0.1:4174 over the GI core variant (scripts/gi-core/serve.mjs; reused when it answers);
//       3. the screen's own server (web/scripts/serve.mjs of the consumer, built with `npm ci && npm run build` there).
//   npm run demo:countries:stop
//       stops, in reverse order, only what `start` started (recorded in .cache/demo/countries.json) and checks that its
//       processes are gone and its ports are free. Data is kept: the Reference container is stopped, not removed, and
//       gi-dev is never touched. Services the demo reused, or anything it did not start, are left running.
//   npm run demo:countries:status
// Logs: .cache/demo/<service>.log. Test users and their passwords are in the target's secret file (path only).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
import { root } from '../supabase/status.mjs';
import { CONTAINER, REFERENCE_API, referenceHealthy, siblingsDir, stopReference } from '../reference/local.mjs';
import { parseTarget, secretFile } from '../gi-core/target.mjs';

const STATE_DIR = join(root, '.cache', 'demo');
const STATE = join(STATE_DIR, 'countries.json');
const BRANDING_PORT = 4174;
const BRANDING = `http://127.0.0.1:${BRANDING_PORT}`;
const REFERENCE_PORT = Number(new URL(REFERENCE_API).port);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };

const readState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : undefined);
const writeState = (s) => { mkdirSync(STATE_DIR, { recursive: true }); writeFileSync(STATE, `${JSON.stringify(s, null, 2)}\n`); };
const logFile = (label) => join(STATE_DIR, `${label.toLowerCase()}.log`);

/** The command line of a live process, or '' when there is none (used so a recycled pid is never killed). */
function commandLine(pid) {
  if (process.platform === 'win32') {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true });
    return (r.stdout ?? '').trim();
  }
  try { return readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ').trim(); } catch {}
  return (spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '').trim();
}
const norm = (s) => s.replaceAll('\\', '/').toLowerCase();
/** Alive and still the process the demo started: same pid and the same script on its command line. */
const isOurs = (p) => Boolean(p.pid) && norm(commandLine(p.pid)).includes(norm(p.script));

function killTree(pid) {
  if (process.platform === 'win32') return spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  try { process.kill(-pid, 'SIGTERM'); } catch {} // detached: the child leads its own process group
}
const portOpen = (port) => new Promise((done) => {
  const s = connect({ host: '127.0.0.1', port });
  s.setTimeout(1500);
  s.once('connect', () => { s.destroy(); done(true); });
  s.once('timeout', () => { s.destroy(); done(true); }); // something holds the port but does not answer yet
  s.once('error', () => done(false));
});
async function waitFor(label, check, seconds, child) {
  for (let i = 0; i < seconds; i++) {
    if (await check()) return;
    if (child && child.exitCode !== null) throw new Error(`${label} terminó al iniciar (exit ${child.exitCode}); ver ${logFile(label)}`);
    await sleep(1000);
  }
  throw new Error(`${label} no respondió en ${seconds} s; ver ${logFile(label)}`);
}

// Reused only if it is the Supabase branding service (a pglite demo server on the same port is not).
async function brandingUp() {
  try {
    const r = await fetch(`${BRANDING}/api/branding/session`, { signal: AbortSignal.timeout(3000) });
    const body = await r.json().catch(() => ({}));
    if ((r.status === 401 || r.status === 200) && body.backend !== 'supabase') throw new Error(`el puerto ${BRANDING_PORT} tiene un servicio de branding ${body.backend ?? 'desconocido'}, no Supabase; detenerlo y reintentar`);
    return r.status === 401 || r.status === 200;
  } catch (e) { if (e.message?.startsWith('el puerto')) throw e; return false; }
}
const countriesUp = (port) => async () => { try { return (await fetch(`http://127.0.0.1:${port}/countries/`, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; } };

/** Starts a service detached from this terminal (it outlives this command) and records it before waiting for it. */
function launch(state, label, script, args, port, opts = {}) {
  mkdirSync(STATE_DIR, { recursive: true });
  const out = openSync(logFile(label), 'a');
  const child = spawn(process.execPath, [script, ...args], { detached: true, stdio: ['ignore', out, out], windowsHide: true, ...opts });
  child.unref();
  state.processes.push({ label, pid: child.pid, script, port });
  writeState(state);
  return child;
}

async function stop({ quiet } = {}) {
  const state = readState();
  if (!state) {
    if (!quiet) console.log('No hay una demo iniciada con `npm run demo:countries`: nada que detener (no se toca ningún otro servicio).');
    return true;
  }
  let ok = true;
  for (const p of [...state.processes].reverse()) {
    if (!isOurs(p)) { console.log(`${p.label}: ya no estaba activo (pid ${p.pid})`); continue; }
    const gone = async (tries) => { for (let i = 0; i < tries; i++) { if (!isOurs(p) && !(await portOpen(p.port))) return true; await sleep(500); } return false; };
    let how = 'detenido';
    // Reference first gets its own ordered stop: its `up` process ends the API, stops the container and exits.
    if (p.label === 'Reference') { await stopReference(); how = 'detenido en orden'; }
    if (p.label !== 'Reference' || !(await gone(30))) { killTree(p.pid); if (p.label === 'Reference') how = 'detenido (forzado tras 15 s)'; }
    const freed = await gone(20);
    console.log(`${p.label}: ${how} (pid ${p.pid}${freed ? `, puerto ${p.port} libre` : `; el puerto ${p.port} sigue ocupado`})`);
    ok &&= freed;
  }
  if (state.referenceStarted) {
    // Idempotent: makes sure the container is stopped with `docker stop` (clean shutdown), never removed.
    await stopReference();
    const st = (spawnSync('docker', ['inspect', '-f', '{{.State.Status}}', CONTAINER], { encoding: 'utf8' }).stdout ?? '').trim();
    console.log(`Reference: contenedor ${CONTAINER} ${st === 'exited' ? 'detenido' : st}; datos conservados`);
    ok &&= st === 'exited';
  }
  if (ok) rmSync(STATE, { force: true });
  else console.error(`Quedó algo activo; el estado se conserva en ${STATE} para reintentar \`npm run demo:countries:stop\`.`);
  return ok;
}

function status() {
  const state = readState();
  if (!state) console.log('Demo: no iniciada por `npm run demo:countries`.');
  else {
    console.log(`Demo iniciada ${state.startedAt} · ${state.url}`);
    for (const p of state.processes) console.log(`  ${p.label}: ${isOurs(p) ? 'activo' : 'inactivo'} · pid ${p.pid} · puerto ${p.port}`);
    for (const r of state.reused ?? []) console.log(`  ${r}: reutilizado (stop no lo detiene)`);
  }
  const container = (spawnSync('docker', ['inspect', '-f', '{{.State.Status}}', CONTAINER], { encoding: 'utf8' }).stdout ?? '').trim() || 'ausente';
  console.log(`  contenedor ${CONTAINER}: ${container}`);
}

async function start() {
  const target = process.argv.includes('--target') ? parseTarget(process.argv) : 'gi-dev';
  const port = Number(arg('--port', 4180));
  const web = resolve(arg('--web', process.env.GI_COUNTRIES_WEB ?? join(siblingsDir(), 'gi-common-reference', 'web')));
  if (!existsSync(join(web, 'scripts', 'serve.mjs'))) { console.error(`No se encontró la pantalla de Países en ${web} (usar --web <ruta a gi-common-reference/web>)`); process.exit(2); }
  if (!existsSync(join(web, 'dist', 'index.html'))) { console.error(`Falta el build de la pantalla: cd "${web}" && npm ci && npm run build`); process.exit(2); }

  const previous = readState();
  if (previous) {
    if (previous.processes.every(isOurs) && (await countriesUp(previous.port)())) { console.log(`La demo ya está iniciada: ${previous.url}\nDetener: npm run demo:countries:stop`); return; }
    console.log('Había una demo anterior incompleta: se detiene lo que quede de ella.');
    if (!(await stop({ quiet: true }))) process.exit(1);
  }
  if (await portOpen(port)) { console.error(`El puerto ${port} está ocupado por otro proceso; usar --port <otro>`); process.exit(2); }

  const url = `http://127.0.0.1:${port}/countries/`;
  const state = { startedAt: new Date().toISOString(), url, port, target, web, referenceStarted: false, processes: [], reused: [] };
  writeState(state);
  try {
    if (await referenceHealthy()) { state.reused.push('Reference'); console.log(`Reference: reutilizada en ${REFERENCE_API}`); }
    else {
      if (await portOpen(REFERENCE_PORT)) throw new Error(`el puerto ${REFERENCE_PORT} está ocupado y no responde como Reference`);
      console.log('Reference: iniciando (Postgres propio con el release PREP; la primera vez tarda unos minutos)…');
      state.referenceStarted = true;
      const child = launch(state, 'Reference', join(root, 'scripts/reference/local.mjs'), ['up', '--ttl', '240'], REFERENCE_PORT, { cwd: root });
      await waitFor('Reference', referenceHealthy, 600, child);
    }
    if (await brandingUp()) { state.reused.push('Branding'); console.log(`Branding: reutilizado en ${BRANDING}`); }
    else {
      if (await portOpen(BRANDING_PORT)) throw new Error(`el puerto ${BRANDING_PORT} está ocupado y no responde como servicio de branding`);
      const child = launch(state, 'Branding', join(root, 'scripts/gi-core/serve.mjs'), ['--target', target, '--port', String(BRANDING_PORT)], BRANDING_PORT, { cwd: root });
      await waitFor('Branding', brandingUp, 120, child);
    }
    const child = launch(state, 'Paises', join(web, 'scripts/serve.mjs'), ['--port', String(port)], port, { cwd: web, env: { ...process.env, GI_REFERENCE_URL: REFERENCE_API, GI_BRANDING_URL: BRANDING } });
    await waitFor('Paises', countriesUp(port), 30, child);
    writeState(state);
  } catch (e) {
    console.error(`No se pudo iniciar la demo: ${e.message}\nSe detiene lo que se inició:`);
    await stop({ quiet: true });
    process.exit(1);
  }
  console.log(`\nDemo lista: ${url}`);
  console.log(`Marca: Supabase ${target} · usuarios de prueba (ficticios) y contraseñas en ${secretFile(target, 'test-users.json').file}`);
  console.log(`Detener todo: npm run demo:countries:stop · estado: npm run demo:countries:status · logs: ${STATE_DIR}`);
  console.log('Reference, si la inició la demo, se detiene sola a las 4 h.');
}

const cmd = ['start', 'stop', 'status'].includes(process.argv[2]) ? process.argv[2] : 'start';
if (cmd === 'stop') process.exit((await stop()) ? 0 : 1);
else if (cmd === 'status') status();
else await start();

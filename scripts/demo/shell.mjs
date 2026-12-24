#!/usr/bin/env node
// Demo of the GI Shell (DESIGN-04). One command starts it in the background, another stops it.
//   npm run demo:shell                          example users, tenants and country data (no Docker, no network)
//   npm run demo:shell -- --reference real      countries from GI-COMMON-REFERENCE (scripts/reference/local.mjs)
//   npm run demo:shell -- --identity branding [--target local|gi-dev]
//       users, memberships and published brands from the branding service (scripts/gi-core/serve.mjs). The default
//       target is the local Supabase stack; gi-dev only when named (signing in creates Auth sessions there).
//   npm run demo:shell:status
//   npm run demo:shell:stop                     stops only what this demo started; keeps data
// State and logs: .cache/demo/. Options: --port 4200.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { root } from '../supabase/status.mjs';
import { CONTAINER, REFERENCE_API, commandLine, referenceHealthy, stopReference } from '../reference/local.mjs';

const DIR = join(root, '.cache', 'demo');
const STATE = join(DIR, 'shell.json');
const BRANDING_PORT = 4174;
const BRANDING = `http://127.0.0.1:${BRANDING_PORT}`;
const REFERENCE_PORT = Number(new URL(REFERENCE_API).port);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const readState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : undefined);
const writeState = (s) => { mkdirSync(DIR, { recursive: true }); writeFileSync(STATE, `${JSON.stringify(s, null, 2)}\n`); };
const logFile = (label) => join(DIR, `shell-${label.toLowerCase()}.log`);
const norm = (s) => s.replaceAll('\\', '/').toLowerCase();
/** Alive and still the process the demo started: same pid and the same script on its command line. */
const isOurs = (p) => Boolean(p.pid) && norm(commandLine(p.pid)).includes(norm(p.script));
const killTree = (pid) => {
  if (process.platform === 'win32') return void spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  try { process.kill(-pid, 'SIGTERM'); } catch {} // detached: the child leads its own process group
};
const portOpen = (port) => new Promise((done) => {
  const s = connect({ host: '127.0.0.1', port });
  s.setTimeout(1500);
  s.once('connect', () => { s.destroy(); done(true); });
  s.once('timeout', () => { s.destroy(); done(true); });
  s.once('error', () => done(false));
});
const answers = (url, ok) => async () => { try { return ok(await fetch(url, { signal: AbortSignal.timeout(3000) })); } catch { return false; } };
const brandingUp = answers(`${BRANDING}/api/branding/session`, (r) => r.status === 401 || r.status === 200);

async function waitFor(label, check, seconds, child) {
  for (let i = 0; i < seconds; i++) {
    if (await check()) return;
    if (child.exitCode !== null) throw new Error(`${label} terminó al iniciar (exit ${child.exitCode}); ver ${logFile(label)}`);
    await sleep(1000);
  }
  throw new Error(`${label} no respondió en ${seconds} s; ver ${logFile(label)}`);
}

function launch(state, label, script, args, port, env = process.env) {
  const out = openSync(logFile(label), 'a');
  const child = spawn(process.execPath, [script, ...args], { cwd: root, env, detached: true, stdio: ['ignore', out, out], windowsHide: true });
  child.unref();
  state.processes.push({ label, pid: child.pid, script, port });
  writeState(state);
  return child;
}

async function stop({ quiet } = {}) {
  const state = readState();
  if (!state) { if (!quiet) console.log('No hay una demo del Shell iniciada: nada que detener.'); return true; }
  let ok = true;
  for (const p of [...state.processes].reverse()) {
    if (!isOurs(p)) { console.log(`${p.label}: ya no estaba activo (pid ${p.pid})`); continue; }
    if (p.label === 'Reference') { await stopReference(); for (let i = 0; i < 30 && isOurs(p); i++) await sleep(500); }
    if (isOurs(p)) killTree(p.pid);
    let freed = false;
    for (let i = 0; i < 20 && !freed; i++) { freed = !isOurs(p) && !(await portOpen(p.port)); if (!freed) await sleep(500); }
    console.log(`${p.label}: ${freed ? `detenido, puerto ${p.port} libre` : `el puerto ${p.port} sigue ocupado`} (pid ${p.pid})`);
    ok &&= freed;
  }
  if (state.processes.some((p) => p.label === 'Reference')) {
    await stopReference(); // `docker stop`, never removed: data is kept
    const st = (spawnSync('docker', ['inspect', '-f', '{{.State.Status}}', CONTAINER], { encoding: 'utf8' }).stdout ?? '').trim();
    console.log(`Reference: contenedor ${CONTAINER} ${st || 'inexistente'}`);
    ok &&= ['', 'exited', 'created'].includes(st);
  }
  // The example password belongs to the stopped process.
  rmSync(join(root, '.cache', 'shell'), { recursive: true, force: true });
  if (ok) rmSync(STATE, { force: true });
  else console.error(`Quedó algo activo; reintentar \`npm run demo:shell:stop\` (estado en ${STATE}).`);
  return ok;
}

function status() {
  const state = readState();
  if (!state) return console.log('Demo del Shell: no iniciada.');
  console.log(`Demo del Shell desde ${state.startedAt} · ${state.url} · identidad ${state.identity}, referencia ${state.referenceSource}`);
  for (const p of state.processes) console.log(`  ${p.label}: ${isOurs(p) ? 'activo' : 'inactivo'} · pid ${p.pid} · puerto ${p.port}`);
  for (const r of state.reused) console.log(`  ${r}: reutilizado (stop no lo detiene)`);
}

async function start() {
  const port = Number(arg('--port', 4200));
  const identity = arg('--identity', 'fixtures');
  const referenceSource = arg('--reference', 'fixtures');
  const target = arg('--target', 'local');
  if (!['fixtures', 'branding'].includes(identity) || !['fixtures', 'real'].includes(referenceSource) || !['local', 'gi-dev'].includes(target)) {
    console.error('uso: --identity fixtures|branding  --reference fixtures|real  --target local|gi-dev'); process.exit(2);
  }
  if (!existsSync(join(root, 'apps/shell/dist/index.html'))) { console.error('Falta el build: npm run build && npm run build:shell'); process.exit(2); }
  if (readState()) { console.log('Había una demo anterior: se detiene.'); if (!(await stop({ quiet: true }))) process.exit(1); }
  if (await portOpen(port)) { console.error(`El puerto ${port} está ocupado por otro proceso; usar --port <otro>`); process.exit(2); }

  const url = `http://127.0.0.1:${port}/`;
  const state = { startedAt: new Date().toISOString(), url, identity, referenceSource, processes: [], reused: [] };
  writeState(state);
  try {
    if (referenceSource === 'real') {
      if (await referenceHealthy()) state.reused.push('Reference');
      else {
        if (await portOpen(REFERENCE_PORT)) throw new Error(`el puerto ${REFERENCE_PORT} está ocupado y no responde como Reference`);
        console.log('Reference: iniciando (la primera vez tarda unos minutos)…');
        await waitFor('Reference', referenceHealthy, 600, launch(state, 'Reference', join(root, 'scripts/reference/local.mjs'), ['up', '--ttl', '240'], REFERENCE_PORT));
      }
    }
    if (identity === 'branding') {
      // Never reused: what already listens there does not say which backend or target it serves (it could be gi-dev).
      if (await portOpen(BRANDING_PORT)) throw new Error(`el puerto ${BRANDING_PORT} está ocupado: detener ese servicio y reintentar (no se reutiliza porque no se puede saber contra qué corre)`);
      await waitFor('Branding', brandingUp, 120, launch(state, 'Branding', join(root, 'scripts/gi-core/serve.mjs'), ['--target', target, '--port', String(BRANDING_PORT)], BRANDING_PORT));
    }
    const env = { ...process.env, GI_SHELL_IDENTITY: identity, GI_SHELL_BRANDING_URL: BRANDING, GI_SHELL_REFERENCE: referenceSource === 'real' ? 'http' : 'fixtures', GI_SHELL_REFERENCE_URL: REFERENCE_API };
    await waitFor('Shell', answers(url, (r) => r.ok), 60, launch(state, 'Shell', join(root, 'apps/shell/server/main.mjs'), ['--port', String(port)], port, env));
    writeState(state);
  } catch (e) {
    console.error(`No se pudo iniciar la demo: ${e.message}\nSe detiene lo iniciado:`);
    await stop({ quiet: true });
    process.exit(1);
  }
  console.log(`\nGI Shell: ${url}  (identidad ${identity}${identity === 'branding' ? ` ${target}` : ''}, datos de países ${referenceSource === 'real' ? 'reales de Reference' : 'de ejemplo'})`);
  console.log(identity === 'fixtures'
    ? (process.env.GI_SHELL_FIXTURE_PASSWORD ? 'Usuarios de ejemplo con la contraseña de GI_SHELL_FIXTURE_PASSWORD' : `Usuarios de ejemplo y contraseña: ${join(root, '.cache', 'shell', 'demo-users.json')}`)
    : `Usuarios de prueba (ficticios): ${target === 'gi-dev' ? '~/.gi/gi-dev/test-users.json' : join(root, 'supabase/.temp/gi-core/test-users.json')}`);
  console.log(`Detener: npm run demo:shell:stop · estado: npm run demo:shell:status · logs: ${DIR}`);
}

const cmd = process.argv[2];
if (cmd === 'stop') process.exit((await stop()) ? 0 : 1);
else if (cmd === 'status') status();
else await start();

#!/usr/bin/env node
// Joint demo of the DESIGN-03 web closure: the Countries screen of GI-COMMON-REFERENCE (first real consumer) with
// the real catalog and the tenant brand published in the GI branding service.
//   node scripts/demo/countries.mjs [--target gi-dev|local] [--port 4180] [--web <path>]
// 1. GI-COMMON-REFERENCE API on 127.0.0.1:55480 (reused if healthy; else scripts/reference/local.mjs up --ttl 240).
// 2. Branding API on 127.0.0.1:4174 over the GI core variant (reused if it answers; else scripts/gi-core/serve.mjs).
// 3. The screen's own server (web/scripts/serve.mjs of the consumer, built with `npm ci && npm run build` there).
// Test users and their passwords are in the target's secret file (printed path only). Ctrl+C stops what it started.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { root } from '../supabase/status.mjs';
import { referenceHealthy, REFERENCE_API } from '../reference/local.mjs';
import { parseTarget, secretFile } from '../gi-core/target.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const target = process.argv.includes('--target') ? parseTarget(process.argv) : 'gi-dev';
const port = Number(arg('--port', 4180));
const web = resolve(arg('--web', process.env.GI_COUNTRIES_WEB ?? join(root, '..', 'gi-common-reference', 'web')));
const BRANDING = 'http://127.0.0.1:4174';
const children = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function start(label, cmd, args, opts = {}) {
  const child = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts });
  children.push(child);
  child.on('exit', (code) => { if (!stopping) { console.error(`${label} terminó (exit ${code}); se detiene la demo`); stop(1); } });
  return child;
}
let stopping = false;
function stop(code = 0) {
  stopping = true;
  // On Windows kill() does not run the children's signal handlers: end the whole tree, so no server (and its
  // connection to gi-dev) outlives the demo.
  for (const c of children) {
    if (process.platform === 'win32' && c.pid) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    else c.kill();
  }
  process.exit(code);
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(0));

async function waitFor(label, check, seconds) {
  for (let i = 0; i < seconds; i++) { if (await check()) return; await sleep(1000); }
  throw new Error(`${label} no respondió en ${seconds} s`);
}
// Reused only if it is the Supabase branding service (a pglite demo server on the same port is not).
const brandingUp = async () => {
  try {
    const r = await fetch(`${BRANDING}/api/branding/session`, { signal: AbortSignal.timeout(3000) });
    const body = await r.json().catch(() => ({}));
    if ((r.status === 401 || r.status === 200) && body.backend !== 'supabase') throw new Error(`el puerto 4174 tiene un servicio de branding ${body.backend ?? 'desconocido'}, no Supabase; detenerlo y reintentar`);
    return r.status === 401 || r.status === 200;
  } catch (e) { if (e.message?.startsWith('el puerto')) throw e; return false; }
};

if (!existsSync(join(web, 'scripts', 'serve.mjs'))) { console.error(`No se encontró la pantalla de Países en ${web} (usar --web <ruta a gi-common-reference/web>)`); process.exit(2); }
if (!existsSync(join(web, 'dist', 'index.html'))) { console.error(`Falta el build de la pantalla: cd "${web}" && npm ci && npm run build`); process.exit(2); }

try {
  if (await referenceHealthy()) console.log(`Reference: reutilizada en ${REFERENCE_API}`);
  else {
    console.log('Reference: iniciando (Postgres propio, release PREP incorporado; hasta unos minutos)…');
    start('Reference', process.execPath, [join(root, 'scripts/reference/local.mjs'), 'up', '--ttl', '240']);
    await waitFor('Reference', referenceHealthy, 600);
  }
  if (await brandingUp()) console.log(`Branding: reutilizado en ${BRANDING}`);
  else {
    start('Branding', process.execPath, [join(root, 'scripts/gi-core/serve.mjs'), '--target', target, '--port', '4174']);
    await waitFor('Branding', brandingUp, 120);
  }
  start('Países', process.execPath, [join(web, 'scripts/serve.mjs'), '--port', String(port)], { cwd: web, env: { ...process.env, GI_REFERENCE_URL: REFERENCE_API, GI_BRANDING_URL: BRANDING } });
  await waitFor('Países', async () => { try { return (await fetch(`http://127.0.0.1:${port}/countries/`)).ok; } catch { return false; } }, 30);
  console.log(`\nDemo lista: http://127.0.0.1:${port}/countries/`);
  console.log(`Marca: Supabase ${target} · usuarios de prueba (ficticios) y contraseñas en ${secretFile(target, 'test-users.json').file}`);
  console.log('Ctrl+C detiene lo que esta demo inició.');
} catch (e) {
  console.error(e.message);
  stop(1);
}

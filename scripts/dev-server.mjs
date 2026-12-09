#!/usr/bin/env node
// Local development and test server (no external services). Serves the engine bundle, built theme artifacts,
// e2e pages, the SSR demo and, when present, the pilot app and branding API. Development data only:
// the "gi" palette is PROVISIONAL and fixture-* brands are fictitious.
//
//   node scripts/dev-server.mjs [--port 4173]
//
// Fault injection for tests: /faulty/tamper/<path> (modified bytes), /faulty/slow/<ms>/<path>, /faulty/fail/<path> (503).
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const portArg = process.argv.indexOf('--port');
const port = Number(portArg > 0 ? process.argv[portArg + 1] : process.env.PORT ?? 4173);

const MOUNTS = {
  '/engine/': 'packages/theme-engine/dist/browser/',
  '/themes/': 'packages/tokens/dist/themes/',
  '/e2e/': 'packages/theme-engine/e2e/pages/',
  '/pilot/': 'apps/pilot/dist/',
  '/vendor/fonts/': 'apps/pilot/dist/fonts/',
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/** Maps a URL path to a file under a mount, refusing traversal. */
function resolveFile(urlPath) {
  for (const [prefix, dir] of Object.entries(MOUNTS)) {
    if (!urlPath.startsWith(prefix)) continue;
    const base = join(root, dir);
    const file = normalize(join(base, decodeURIComponent(urlPath.slice(prefix.length))));
    if (!file.startsWith(base.endsWith(sep) ? base : base + sep)) return null;
    if (existsSync(file) && statSync(file).isDirectory()) return existsSync(join(file, 'index.html')) ? join(file, 'index.html') : null;
    return existsSync(file) ? file : null;
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ssrModule;
let branding;

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let path = url.pathname;
  let fault = null;
  const m = /^\/faulty\/(tamper|fail|slow\/(\d+))(\/.*)$/.exec(path);
  if (m) { fault = m[1].startsWith('slow') ? { kind: 'slow', ms: Number(m[2]) } : { kind: m[1] }; path = m[3]; }

  if (path === '/' || path === '/index.html') { res.writeHead(302, { location: '/pilot/' }); return res.end(); }
  if (path === '/ssr') return ssr(url, res);
  if (path.startsWith('/api/branding/')) {
    branding ??= await import('../apps/pilot/server/branding-api.mjs').catch(() => null);
    if (branding) return branding.handle(req, res, url);
  }
  if (path.startsWith('/api/themes/')) {
    branding ??= await import('../apps/pilot/server/branding-api.mjs').catch(() => null);
    if (branding) return branding.handle(req, res, url);
  }
  const file = resolveFile(path);
  if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found'); }
  if (fault?.kind === 'fail') { res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('unavailable'); }
  if (fault?.kind === 'slow') await sleep(fault.ms);
  let body = readFileSync(file);
  if (fault?.kind === 'tamper') body = Buffer.concat([body, Buffer.from('\n[data-gi-theme]{--gi-tampered:1}\n')]);
  const immutable = /\.[0-9a-f]{12}\.(css|json)$/.test(file);
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'content-security-policy': CSP,
    'x-content-type-options': 'nosniff',
    ...(path.startsWith('/themes/') ? { 'access-control-allow-origin': '*' } : {}),
  });
  res.end(body);
}

/** SSR demo: tenant from the (simulated) authorized session; each request is rendered from its own inputs only. */
async function ssr(url, res) {
  ssrModule ??= await import('../packages/theme-engine/dist/server.js');
  const { renderThemeHead, attributeString, effectiveContext, snapshotJson, UNKNOWN_SYSTEM } = ssrModule;
  const tenant = url.searchParams.get('tenant') ?? 'gi';
  const index = JSON.parse(readFileSync(join(root, 'packages/tokens/dist/themes/index.json'), 'utf8'));
  if (!Object.hasOwn(index, tenant)) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('unknown tenant'); }
  const manifest = JSON.parse(readFileSync(join(root, 'packages/tokens/dist', index[tenant].manifest), 'utf8'));
  const delay = Number(url.searchParams.get('delay') ?? 0);
  if (delay) await sleep(delay);
  const scheme = url.searchParams.get('scheme');
  const ctx = effectiveContext(manifest, scheme ? { v: 1, scheme } : undefined, UNKNOWN_SYSTEM);
  const base = `/themes/${tenant}/r${manifest.brandRevision}/`;
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SSR ${tenant}</title>
${renderThemeHead(manifest, ctx, base)}
<link rel="stylesheet" href="/e2e/page.css">
<script type="application/json" id="gi-theme-snapshot">${snapshotJson(manifest, ctx)}</script>
<script type="module" src="/e2e/ssr-hydrate.js"></script>
</head><body>
<main id="scope" ${attributeString(ctx)} data-gi-manifest="${base}manifest.json">
<h1>Tenant ${tenant}</h1><p class="sample">Contenido renderizado en el servidor.</p>
</main></body></html>`;
  res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'private, no-store', 'content-security-policy': CSP, vary: 'cookie' });
  res.end(html);
}

createServer((req, res) => { handle(req, res).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end('error'); }); })
  .listen(port, '127.0.0.1', () => console.log(`gi dev server http://127.0.0.1:${port}/  (pilot: /pilot/, engine e2e: /e2e/engine.html, SSR: /ssr?tenant=fixture-teal)`));

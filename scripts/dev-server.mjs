#!/usr/bin/env node
// Local development and test server (no external services). Serves the engine bundle, built theme artifacts,
// e2e pages, the SSR demo and, when present, the pilot app and branding API. Development data only:
// the "gi" palette is the approved GI identity and fixture-* brands are fictitious.
//
//   node scripts/dev-server.mjs [--port 4173]
//
// Fault injection for tests: /faulty/tamper/<path> (modified bytes), /faulty/slow/<ms>/<path>, /faulty/fail/<path> (503).
import { fork } from 'node:child_process';
import { Agent, createServer, request } from 'node:http';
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
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/** Maps a URL path to a file under a mount, refusing traversal. */
function resolveFile(urlPath) {
  for (const [prefix, dir] of Object.entries(MOUNTS)) {
    if (!urlPath.startsWith(prefix)) continue;
    const base = join(root, dir);
    let rel;
    try { rel = decodeURIComponent(urlPath.slice(prefix.length)); } catch { return null; } // malformed %-escape: not a file (404), not a 500
    const file = normalize(join(base, rel));
    if (!file.startsWith(base.endsWith(sep) ? base : base + sep)) return null;
    if (existsSync(file) && statSync(file).isDirectory()) return existsSync(join(file, 'index.html')) ? join(file, 'index.html') : null;
    return existsSync(file) ? file : null;
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ssrModule;
let branding;

// The branding API runs in a child process so its CPU-bound work never stalls the static files (see branding-server.mjs).
function startBranding() {
  const entry = join(root, 'apps/pilot/server/branding-server.mjs');
  if (!existsSync(entry)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const child = fork(entry, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    child.once('message', (m) => resolve(m.port));
    child.once('exit', (code, signal) => { console.error('branding API exited', code, signal); branding = undefined; resolve(null); });
    process.once('exit', () => child.kill());
  });
}
// Proxy to the branding child over a dedicated keep-alive pool. Not `Connection: close` (agent: false): on Windows the
// child then reset large responses mid-body (ECONNRESET, truncated JSON). Pooled sockets idle at most 60 s, below the
// child's 120 s keepAliveTimeout, so the pool never reuses a socket the child is closing. The body is read whole
// (1 MB limit) and sent with an explicit content-length.
const brandingAgent = new Agent({ keepAlive: true, timeout: 60_000 });
function proxy(req, res, port) {
  const chunks = [];
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > 1e6) { res.writeHead(413); res.end('body too large'); req.destroy(); } else chunks.push(c); });
  req.on('end', () => {
    if (res.writableEnded) return;
    const body = Buffer.concat(chunks);
    const { 'transfer-encoding': _te, 'content-length': _cl, connection: _c, ...headers } = req.headers;
    const upstream = request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers: { ...headers, 'content-length': body.length }, agent: brandingAgent }, (r) => {
      const { connection: _rc, 'keep-alive': _ka, 'transfer-encoding': _rte, ...out } = r.headers;
      res.writeHead(r.statusCode, out);
      r.pipe(res);
    });
    upstream.on('error', (e) => { console.error('branding proxy', req.method, req.url, e.code); if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'branding API unavailable' })); });
    upstream.end(body);
  });
}

// GI-COMMON-REFERENCE: a read-only proxy to its public HTTP API (scripts/reference/local.mjs runs it locally).
// Only the lookups the pilot uses, GET only, and only a locale_id query: the pilot cannot write or browse the catalog.
const REFERENCE = process.env.GI_REFERENCE_URL ?? 'http://127.0.0.1:55480';
const REFERENCE_PATHS = /^\/v1\/(locales\/by-code\/[a-z]{2,3}|countries\/by-alpha2\/[A-Z]{2}|currencies\/by-code\/[A-Z]{3})$/;
async function referenceProxy(req, res, url) {
  const path = url.pathname.slice('/api/reference'.length);
  const params = [...url.searchParams.keys()];
  const reply = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(body); };
  if (req.method !== 'GET') return reply(405, JSON.stringify({ error: 'read-only' }));
  if (!REFERENCE_PATHS.test(path) || params.some((k) => k !== 'locale_id') || (url.searchParams.has('locale_id') && !/^[0-9a-f-]{36}$/.test(url.searchParams.get('locale_id')))) return reply(404, JSON.stringify({ error: 'not found' }));
  try {
    // 12 s: above the ~10 s local loopback stalls documented in docs/ROADMAP.md, below the page's own 15 s.
    const r = await fetch(`${REFERENCE}${path}${url.search}`, { signal: AbortSignal.timeout(12_000) });
    return reply(r.status, await r.text(), r.headers.get('content-type') ?? 'application/json');
  } catch {
    return reply(502, JSON.stringify({ error: 'reference catalog unavailable' }));
  }
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let path = url.pathname;
  let fault = null;
  const m = /^\/faulty\/(tamper|fail|slow\/(\d+))(\/.*)$/.exec(path);
  if (m) { fault = m[1].startsWith('slow') ? { kind: 'slow', ms: Number(m[2]) } : { kind: m[1] }; path = m[3]; }

  if (path === '/' || path === '/index.html') { res.writeHead(302, { location: '/pilot/' }); return res.end(); }
  if (path === '/ssr') return ssr(url, res);
  if (path.startsWith('/api/reference/')) return referenceProxy(req, res, url);
  if (path.startsWith('/api/branding/') || path.startsWith('/api/themes/')) {
    branding ??= startBranding();
    const port = await branding;
    if (port) return proxy(req, res, port);
  }
  const file = resolveFile(path);
  if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found'); }
  if (fault?.kind === 'fail') { res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('unavailable'); }
  if (fault?.kind === 'slow') await sleep(fault.ms);
  let body = readFileSync(file);
  if (fault?.kind === 'tamper') body = Buffer.concat([body, Buffer.from('\n[data-gi-theme]{--gi-tampered:1}\n')]);
  const immutable = /\.[0-9a-f]{12}\.(css|json)$/.test(file);
  // Explicit content-length: headers and body leave in one write. Chunked, the terminating chunk could travel
  // separately and, under the local loopback stalls documented in docs/ROADMAP.md, arrive one stall later.
  res.writeHead(200, {
    'content-length': body.length,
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
  res.writeHead(200, { 'content-length': Buffer.byteLength(html), 'content-type': TYPES['.html'], 'cache-control': 'private, no-store', 'content-security-policy': CSP, vary: 'cookie' });
  res.end(html);
}

const server = createServer((req, res) => { handle(req, res).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end('error'); }); });
// Browsers reuse idle keep-alive connections. With Node's 5 s default the server can close a socket while WebKit sends
// a request on it ("Load failed"; a POST is not retried). Idle sockets are kept longer than browsers keep them.
server.keepAliveTimeout = 120_000;
server.headersTimeout = 125_000;
server.listen(port, '127.0.0.1', () => console.log(`gi dev server http://127.0.0.1:${port}/  (pilot: /pilot/, engine e2e: /e2e/engine.html, SSR: /ssr?tenant=fixture-teal)`));

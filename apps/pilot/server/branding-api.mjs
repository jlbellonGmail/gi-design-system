// Development branding API for the pilot demo. Stands in for the real GI backend (pending integration):
// Postgres via PGlite in process, the RLS migration, and a SIMULATED session cookie (no real authentication).
// Each request runs as the session's tenant; the service and RLS both enforce isolation.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
let ready;
async function init() {
  const { PGlite } = await import('@electric-sql/pglite');
  const branding = await import(new URL(`file:///${join(repo, 'packages/branding/dist/index.js').replace(/\\/g, '/')}`).href);
  const build = await import(new URL(`file:///${join(repo, 'packages/theme-build/dist/index.js').replace(/\\/g, '/')}`).href);
  const db = new PGlite();
  await branding.applyMigrations(db);
  const service = branding.createBrandingService({ repository: branding.postgresRepository(db), catalog: build.loadBundledCatalog() });
  return { service, catalog: build.loadBundledCatalog(), BrandingError: branding.BrandingError };
}

// Only fictitious tenants: the two named fixtures plus throwaway fixture-* tenants used by the e2e tests.
const TENANTS = { has: (t) => typeof t === 'string' && /^fixture-[a-z0-9-]{1,48}$/.test(t) };
// Explicit content-length: the response leaves as one write, never as a chunked stream (see scripts/dev-server.mjs).
const send = (res, status, body, headers = {}) => { const json = JSON.stringify(body); res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(json), ...headers }); res.end(json); };
const readBody = (req) => new Promise((resolve, reject) => {
  let s = '';
  req.on('data', (c) => { s += c; if (s.length > 1e6) { reject(new Error('body too large')); req.destroy(); } });
  req.on('error', reject);
  req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(e); } });
});
function session(req) {
  const m = /(?:^|;\s*)gi_demo_session=([a-z0-9-]+)\.(admin|viewer)(?:;|$)/.exec(req.headers.cookie ?? '');
  return m && TENANTS.has(m[1]) ? { userId: `demo-${m[2]}@${m[1]}`, tenantId: m[1], roles: m[2] === 'admin' ? ['branding-admin'] : [] } : null;
}

export async function handle(req, res, url) {
  ready ??= init();
  const { service, catalog, BrandingError } = await ready;
  const path = url.pathname;
  try {
    if (path === '/api/branding/session' && req.method === 'POST') {
      const { tenantId, role } = await readBody(req);
      if (!TENANTS.has(tenantId) || !['admin', 'viewer'].includes(role)) return send(res, 400, { error: 'invalid session' });
      return send(res, 200, { tenantId, role, tokenVersion: catalog.tokenVersion }, { 'set-cookie': `gi_demo_session=${tenantId}.${role}; Path=/; HttpOnly; SameSite=Strict` });
    }
    const actor = session(req);
    if (!actor) return send(res, 401, { error: 'no session' });
    if (path === '/api/branding/session' && req.method === 'GET') return send(res, 200, { tenantId: actor.tenantId, roles: actor.roles, tokenVersion: catalog.tokenVersion });
    if (path === '/api/branding/drafts' && req.method === 'POST') return send(res, 200, await service.saveDraft(actor, (await readBody(req)).spec));
    let m;
    if ((m = /^\/api\/branding\/drafts\/([0-9a-f-]{36})\/preview$/.exec(path)) && req.method === 'POST') { await readBody(req); return send(res, 200, await service.preview(actor, actor.tenantId, m[1])); } // body consumed: never answered unread
    if ((m = /^\/api\/branding\/drafts\/([0-9a-f-]{36})\/publish$/.exec(path)) && req.method === 'POST') return send(res, 200, await service.publish(actor, actor.tenantId, m[1], (await readBody(req)).expectedActive ?? null));
    if (path === '/api/branding/rollback' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, await service.rollback(actor, actor.tenantId, b.toRevision, b.expectedActive)); }
    if (path === '/api/branding/history' && req.method === 'GET') return send(res, 200, await service.history(actor, actor.tenantId));
    if ((m = /^\/api\/themes\/([a-z0-9-]+)\/active$/.exec(path))) {
      const active = await service.active(actor, m[1]);
      return active ? send(res, 200, active.manifest) : send(res, 404, { error: 'no active revision' });
    }
    if ((m = /^\/api\/themes\/([a-z0-9-]+)\/r(\d+)\/([a-z0-9][a-z0-9.-]{0,127}\.(?:css|json))$/.exec(path))) {
      const a = await service.artifact(actor, m[1], Number(m[2]), m[3]);
      if (!a) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'content-type': a.mediaType, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(a.content) });
      return res.end(a.content);
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    if (e instanceof BrandingError) return send(res, e.code === 'FORBIDDEN' ? 403 : e.code === 'NOT_FOUND' ? 404 : e.code === 'REVISION_CONFLICT' ? 409 : 422, { code: e.code, message: e.message, details: e.details });
    return send(res, 400, { error: String(e?.message ?? e) });
  }
}

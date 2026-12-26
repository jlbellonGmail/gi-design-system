// Development branding API for the pilot demo. Two backends, chosen by GI_BRANDING_BACKEND:
//  - "pglite" (default): Postgres via PGlite in process, the RLS migrations and a SIMULATED session cookie
//    (fictitious tenant and role picked in the page). Used by the browser tests; no Docker needed.
//  - "supabase": a Supabase project: real Auth sessions (password sign-in, token verified by Auth on every request,
//    HttpOnly cookie), Postgres with the user's claims so the membership policies apply (role `authenticated`, or
//    GI_BRANDING_DB_ROLE: gi_branding_runtime in the GI core variant, scoped to branding only), and
//    tenant logos in Supabase Storage under the user's own token. Two variants:
//      · local stack (scripts/supabase): tables in public, memberships in gi_tenant_member, bucket gi-tenant-assets;
//      · GI core (scripts/gi-core, local replica or gi-dev): GI_BRANDING_SCHEMA=gi_branding, memberships and roles
//        from the existing core module, GI_BRANDING_BUCKET=gi-branding-assets, the pool connected as the restricted
//        role gi_branding_api, and GI_SUPABASE_DB_CA with the CA that verifies the database certificate.
// In both, each request runs as the session's tenant; the service and row level security enforce isolation.
// A development service: every response says so (x-gi-service), and an unexpected error is logged here with a
// reference and answered 500 without its message (database errors never reach the client).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const BACKEND = process.env.GI_BRANDING_BACKEND === 'supabase' ? 'supabase' : 'pglite';
const dist = (p) => new URL(`file:///${join(repo, p).replace(/\\/g, '/')}`).href;
let ready;

async function init() {
  const branding = await import(dist('packages/branding/dist/index.js'));
  const build = await import(dist('packages/theme-build/dist/index.js'));
  const catalog = build.loadBundledCatalog();
  if (BACKEND === 'supabase') {
    const { default: pg } = await import('pg');
    const cfg = { url: process.env.GI_SUPABASE_URL, publishableKey: process.env.GI_SUPABASE_PUBLISHABLE_KEY };
    if (!cfg.url || !cfg.publishableKey || !process.env.GI_SUPABASE_DB_URL) throw new Error('Supabase backend: GI_SUPABASE_URL, GI_SUPABASE_PUBLISHABLE_KEY and GI_SUPABASE_DB_URL are required (npm run demo:supabase sets them)');
    const schema = process.env.GI_BRANDING_SCHEMA || undefined;
    if (schema !== undefined && !/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('GI_BRANDING_SCHEMA: invalid identifier');
    const bucket = process.env.GI_BRANDING_BUCKET || 'gi-tenant-assets';
    const role = process.env.GI_BRANDING_DB_ROLE || 'authenticated';
    if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error('GI_BRANDING_DB_ROLE: invalid identifier');
    const ca = process.env.GI_SUPABASE_DB_CA;
    const ssl = ca ? { ca: readFileSync(ca, 'utf8'), rejectUnauthorized: true, ...(process.env.GI_SUPABASE_DB_SERVERNAME ? { servername: process.env.GI_SUPABASE_DB_SERVERNAME } : {}) } : undefined;
    // A remote database is reached only over verified TLS: without a pinned CA, only loopback is accepted.
    const dbHost = new URL(process.env.GI_SUPABASE_DB_URL).hostname;
    if (!ssl && !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(dbHost)) throw new Error(`GI_SUPABASE_DB_URL points to ${dbHost}: a remote database needs GI_SUPABASE_DB_CA (verified TLS)`);
    const db = branding.supabasePgClient(new pg.Pool({ connectionString: process.env.GI_SUPABASE_DB_URL, max: 8, ...(ssl ? { ssl } : {}) }));
    return { branding, catalog, cfg, db, schema, bucket, role };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await branding.applyMigrations(db);
  return { branding, catalog, service: branding.createBrandingService({ repository: branding.postgresRepository(db), catalog, onUnverified }) };
}

// pglite backend: only fictitious tenants, the two named fixtures plus throwaway fixture-* tenants of the e2e tests.
const TENANTS = { has: (t) => typeof t === 'string' && /^fixture-[a-z0-9-]{1,48}$/.test(t) };
// Explicit content-length: the response leaves as one write, never as a chunked stream (see scripts/dev-server.mjs).
// An unexpected error: logged here with a reference, answered without its message.
const fail = (res, e) => { const ref = randomUUID().slice(0, 8); console.error(`[gi-branding-api ${ref}]`, e); return send(res, 500, { error: 'internal error', ref }, { connection: 'close' }); };
// A published revision that does not verify against its spec and the gates is withheld; the server log says which.
const onUnverified = (tenantId, revision, reason) => console.error(`[gi-branding-api] revision withheld: ${tenantId}/${revision}: ${reason}`);
export const SERVICE_HEADER = { 'x-gi-service': 'gi-branding-api; stage=development' };
const send = (res, status, body, headers = {}) => { const json = JSON.stringify(body); res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(json), ...SERVICE_HEADER, ...headers }); res.end(json); };
const readRaw = (req, limit) => new Promise((resolve, reject) => {
  const chunks = [];
  let size = 0;
  // Over the limit, the rest of the body is read and discarded so the 413 reaches the client (closing a socket with
  // unread data resets it); past 8 times the limit the connection is dropped.
  req.on('data', (c) => {
    size += c.length;
    if (size > 8 * limit) req.destroy();
    else if (size <= limit) chunks.push(c);
  });
  req.on('error', reject);
  req.on('close', () => reject(Object.assign(new Error('body too large'), { status: 413 })));
  req.on('end', () => (size > limit ? reject(Object.assign(new Error('body too large'), { status: 413 })) : resolve(Buffer.concat(chunks))));
});
class BodyError extends Error {}
const readBody = async (req) => {
  const b = await readRaw(req, 1e6);
  let v;
  try { v = b.length ? JSON.parse(b.toString('utf8')) : {}; } catch { throw new BodyError('invalid JSON body'); }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new BodyError('invalid JSON body');
  return v;
};
// A malformed percent-escape in a cookie is no session (never an exception): the request is answered as unauthenticated.
const decode = (v) => { try { return decodeURIComponent(v); } catch { return undefined; } };
const cookie = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie ?? '')?.[1];
// Logos are served as inert images: own media type, no sniffing, and a CSP that forbids everything inside an SVG.
const sendAsset = (res, a) => {
  res.writeHead(200, { ...SERVICE_HEADER, 'content-type': a.mediaType, 'content-length': a.content.length, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
  res.end(Buffer.from(a.content));
};

function simulatedActor(req) {
  const m = /^([a-z0-9-]+)\.(admin|viewer)$/.exec(cookie(req, 'gi_demo_session') ?? '');
  return m && TENANTS.has(m[1]) ? { userId: `demo-${m[2]}@${m[1]}`, tenantId: m[1], roles: m[2] === 'admin' ? ['branding-admin'] : [] } : null;
}

/** Supabase: the session's user (verified by Auth), its memberships (read under RLS) and a service bound to it. */
async function supabaseContext(ctx, req) {
  const raw = cookie(req, 'gi_sb_at');
  if (!raw) return null;
  const token = decode(raw);
  if (!token) return null;
  const { branding, catalog, cfg, db, schema, bucket, role } = ctx;
  const user = await branding.supabaseUser(cfg, token);
  if (!user) return null;
  // The token too: in the GI core variant (gi-core/008) the database takes the identity only from it, verified by Auth.
  const memberships = await branding.supabaseMemberships(db, user, { schema, role, accessToken: token });
  const chosen = decode(cookie(req, 'gi_sb_tenant') ?? '') ?? '';
  const m = memberships.find((x) => x.tenantId === chosen) ?? memberships[0];
  if (!m) return { user, memberships, actor: null };
  const service = branding.createBrandingService({ repository: branding.postgresRepository(db, { role, jwtClaims: branding.supabaseClaims(user), schema, accessToken: token }), catalog, blobs: branding.supabaseStorageBlobs(cfg, token, bucket), onUnverified });
  return { user, memberships, service, actor: { userId: user.email ?? user.id, tenantId: m.tenantId, roles: m.role === 'branding-admin' ? ['branding-admin'] : [] } };
}

export async function handle(req, res, url) {
  ready ??= init();
  let ctx;
  try { ctx = await ready; } catch (e) { ready = undefined; return fail(res, e); }
  const { catalog, branding } = ctx;
  const path = url.pathname;
  try {
    let actor, service;
    if (BACKEND === 'supabase') {
      if (path === '/api/branding/login' && req.method === 'POST') {
        const { email, password } = await readBody(req);
        const s = typeof email === 'string' && typeof password === 'string' ? await branding.supabaseSignIn(ctx.cfg, email, password) : undefined;
        if (!s) return send(res, 401, { error: 'invalid credentials' });
        return send(res, 200, { ok: true }, { 'set-cookie': [`gi_sb_at=${encodeURIComponent(s.accessToken)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${s.expiresIn}`, 'gi_sb_tenant=; Path=/; Max-Age=0'] });
      }
      if (path === '/api/branding/logout' && req.method === 'POST') {
        // The Auth session ends too, so the token stops working everywhere (and, with gi-core/006 and 007, in the database).
        const raw = cookie(req, 'gi_sb_at');
        const t = raw ? decode(raw) : undefined; // a cookie that cannot be decoded holds no token: nothing to end
        const ended = t ? await branding.supabaseSignOut(ctx.cfg, t).catch(() => false) : true;
        // Not ended: the session may still live, so the cookie stays and the logout can be retried.
        if (!ended) return send(res, 502, { error: 'auth logout failed' });
        return send(res, 200, { ok: true }, { 'set-cookie': ['gi_sb_at=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0', 'gi_sb_tenant=; Path=/; Max-Age=0'] });
      }
      const sc = await supabaseContext(ctx, req);
      if (path === '/api/branding/session' && req.method === 'GET') {
        if (!sc) return send(res, 401, { backend: BACKEND, error: 'no session' });
        return send(res, 200, { backend: BACKEND, email: sc.user.email, memberships: sc.memberships, tenantId: sc.actor?.tenantId ?? null, roles: sc.actor?.roles ?? [], tokenVersion: catalog.tokenVersion });
      }
      if (!sc) return send(res, 401, { backend: BACKEND, error: 'no session' });
      if (!sc.actor) return send(res, 403, { error: 'no tenant membership' });
      ({ actor, service } = sc);
    } else {
      if (path === '/api/branding/session' && req.method === 'POST') {
        const { tenantId, role } = await readBody(req);
        if (!TENANTS.has(tenantId) || !['admin', 'viewer'].includes(role)) return send(res, 400, { error: 'invalid session' });
        return send(res, 200, { backend: BACKEND, tenantId, role, tokenVersion: catalog.tokenVersion }, { 'set-cookie': `gi_demo_session=${tenantId}.${role}; Path=/; HttpOnly; SameSite=Strict` });
      }
      actor = simulatedActor(req);
      service = ctx.service;
      if (!actor) return send(res, 401, { backend: BACKEND, error: 'no session' });
      if (path === '/api/branding/session' && req.method === 'GET') return send(res, 200, { backend: BACKEND, tenantId: actor.tenantId, roles: actor.roles, tokenVersion: catalog.tokenVersion });
    }

    if (path === '/api/branding/drafts' && req.method === 'POST') return send(res, 200, await service.saveDraft(actor, (await readBody(req)).spec));
    let m;
    if ((m = /^\/api\/branding\/drafts\/([0-9a-f-]{36})\/preview$/.exec(path)) && req.method === 'POST') { await readBody(req); return send(res, 200, await service.preview(actor, actor.tenantId, m[1])); } // body consumed: never answered unread
    if ((m = /^\/api\/branding\/drafts\/([0-9a-f-]{36})\/publish$/.exec(path)) && req.method === 'POST') return send(res, 200, await service.publish(actor, actor.tenantId, m[1], (await readBody(req)).expectedActive ?? null));
    if (path === '/api/branding/rollback' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, await service.rollback(actor, actor.tenantId, b.toRevision, b.expectedActive)); }
    if (path === '/api/branding/history' && req.method === 'GET') return send(res, 200, await service.history(actor, actor.tenantId));
    if (path === '/api/branding/assets' && req.method === 'POST') {
      const bytes = await readRaw(req, branding.MAX_ASSET_BYTES + 1);
      return send(res, 200, await service.uploadAsset(actor, actor.tenantId, new Uint8Array(bytes), (req.headers['content-type'] ?? '').split(';')[0].trim()));
    }
    if ((m = /^\/api\/branding\/assets\/([0-9a-f]{64})$/.exec(path)) && req.method === 'GET') {
      const a = await service.draftAsset(actor, actor.tenantId, m[1]);
      return a ? sendAsset(res, a) : send(res, 404, { error: 'not found' });
    }
    if ((m = /^\/api\/themes\/([a-z0-9-]+)\/active$/.exec(path))) {
      const active = await service.active(actor, m[1]);
      return active ? send(res, 200, active.manifest) : send(res, 404, { error: 'no active revision' });
    }
    if ((m = /^\/api\/themes\/([a-z0-9-]+)\/r(\d+)\/(logo-(?:light|dark)\.[0-9a-f]{12}\.(?:svg|png))$/.exec(path))) {
      const a = await service.revisionAsset(actor, m[1], Number(m[2]), m[3]);
      return a ? sendAsset(res, a) : send(res, 404, { error: 'not found' });
    }
    if ((m = /^\/api\/themes\/([a-z0-9-]+)\/r(\d+)\/([a-z0-9][a-z0-9.-]{0,127}\.(?:css|json))$/.exec(path))) {
      const a = await service.artifact(actor, m[1], Number(m[2]), m[3]);
      if (!a) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { ...SERVICE_HEADER, 'content-type': a.mediaType, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(a.content) });
      return res.end(a.content);
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    if (e instanceof branding.BrandingError) return send(res, e.code === 'FORBIDDEN' ? 403 : e.code === 'NOT_FOUND' ? 404 : e.code === 'REVISION_CONFLICT' ? 409 : 422, { code: e.code, message: e.message, details: e.details });
    if (e?.status === 413) return send(res, 413, { code: 'INVALID_ASSET', message: 'body too large' }, { connection: 'close' });
    if (e instanceof BodyError) return send(res, 400, { error: 'invalid JSON body' });
    return fail(res, e);
  }
}

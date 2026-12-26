// The GI Shell server: a backend-for-frontend that owns the session and authorizes every protected operation
// (DESIGN-04). The page never holds a provider token and never decides what a user may read.
//   POST /api/shell/login | logout | tenant      GET /api/shell/context
//   GET  /api/shell/themes/<tenant>/(active | r<n>/<file>)     only the active tenant
//   GET  /api/modules/countries/v1/...                          module APIs: session, context, membership, module, action
//   GET|POST /api/shell/admin/modules    GET /api/shell/admin/audit      GI superadmin only (DESIGN-05)
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { Conflict } from './module-store.mjs';
import { createModuleService } from './modules.mjs';
import { TENANT, THEME_PATH, Unavailable } from './providers.mjs';
import { referenceRoute } from './reference.mjs';
import { createSessionStore } from './sessions.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const THEME_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/i;
export const SERVICE_HEADER = { 'x-gi-service': 'gi-shell; stage=development' };

/** At most `max` failed sign-ins per key in the window. In memory, per process. */
export function createRateLimit({ max = 5, windowMs = 300_000, now = Date.now } = {}) {
  const failures = new Map();
  const recent = (key) => (failures.get(key) ?? []).filter((t) => now() - t < windowMs);
  return {
    blocked: (key) => recent(key).length >= max,
    fail(key) { if (failures.size > 5000) failures.clear(); failures.set(key, [...recent(key), now()]); },
    reset: (key) => failures.delete(key),
    /** Takes back one attempt that did not turn out to be a failure. */
    release(key) { failures.set(key, recent(key).slice(0, -1)); },
  };
}

export function createShellServer({
  provider, reference, distDir, modules = createModuleService(), superadmins = [], sessions, sessionOptions = {}, secureCookies = false,
  allowedHosts = [], rateLimit = createRateLimit(), ipLimit = createRateLimit({ max: 30 }), log = console.error,
}) {
  const store = sessions ?? createSessionStore({
    ...sessionOptions,
    onExpire: (s) => {
      const failed = () => log('[gi-shell] could not end an expired provider session');
      Promise.resolve(provider.signOut(s.credential)).then((ended) => { if (!ended) failed(); }, failed);
    },
  });
  const cookieName = secureCookies ? '__Host-gi_shell' : 'gi_shell';
  const cookie = (value, maxAge) => `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`;
  // Who may switch modules is the operator's list, matched against the address the identity provider reports for the
  // session. The Shell does not check that the address was verified: the provider has to require it. Empty: nobody.
  const operators = new Set(superadmins.map((e) => e.trim().toLowerCase()).filter(Boolean));
  const isSuperadmin = (email) => typeof email === 'string' && operators.has(email.toLowerCase());
  const sessionId = (req) => new RegExp(`(?:^|;\\s*)${cookieName}=([A-Za-z0-9_-]{43})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1];
  const baseHeaders = { ...SERVICE_HEADER, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...(secureCookies ? { 'strict-transport-security': 'max-age=31536000' } : {}) };

  const send = (res, status, body, headers = {}) => {
    const buf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    res.writeHead(status, { ...baseHeaders, 'content-type': 'application/json', 'content-length': buf.length, 'cache-control': 'no-store', ...headers });
    res.end(buf);
  };
  const expired = (res) => send(res, 401, { error: 'no session' }, { 'set-cookie': cookie('', 0) });

  // Over the limit the rest is read and discarded, and the 413 is answered when the body ends: answering earlier resets
  // the connection under a client that is still sending. Node's request timeout bounds how long that can take.
  const readJson = (req, limit = 4096) => new Promise((ok, fail) => {
    const chunks = [];
    let size = 0;
    // A client that goes away in the middle of its body is its own error, not one of this server.
    const aborted = () => fail(Object.assign(new Error('request closed'), { status: 400 }));
    req.on('data', (c) => { size += c.length; if (size <= limit) chunks.push(c); });
    req.on('error', aborted);
    req.on('close', aborted);
    req.on('end', () => {
      if (size > limit) return fail(Object.assign(new Error('too large'), { status: 413 }));
      let v;
      try { v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { v = null; }
      if (v === null || typeof v !== 'object' || Array.isArray(v)) fail(Object.assign(new Error('invalid JSON body'), { status: 400 }));
      else ok(v);
    });
  });

  /** A state change only as JSON from this same origin: another site cannot sign a visitor in, out or across. */
  const sameOrigin = (req) => {
    const site = req.headers['sec-fetch-site'];
    if (site !== undefined && site !== 'same-origin' && site !== 'none') return false;
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== `${secureCookies ? 'https' : 'http'}://${req.headers.host}`) return false;
    return /^application\/json(;|$)/i.test(req.headers['content-type'] ?? '');
  };

  /**
   * The session with its membership re-read from the provider, so a revoked membership stops at once. Answers the
   * request itself (and returns undefined) when there is no usable session.
   */
  async function authorize(req, res, { touch = true } = {}) {
    const session = store.get(sessionId(req), { touch });
    if (!session) return void expired(res);
    const who = await provider.describe(session.credential, session.tenantId);
    if (!who) { store.delete(session.id); return void expired(res); }
    if (!who.tenants.length) return void send(res, 403, { error: 'no tenant membership' });
    let tenant = who.tenants.find((t) => t.tenantId === session.tenantId);
    if (!tenant) {
      // The active membership is gone: another one, under a new context so nothing of the old one is served.
      tenant = who.tenants[0];
      session.tenantId = tenant.tenantId;
      store.newContext(session);
    }
    return { session, who, tenant };
  }

  const contextBody = ({ session, who, tenant }) => ({
    user: { email: who.email }, tenant, tenants: who.tenants, modules: [...modules.granted(tenant.tenantId, tenant.role).keys()],
    superadmin: isSuperadmin(who.email), contextId: session.contextId, expiresAt: session.expiresAt, sources: sources(),
  });
  const sources = () => ({ identity: provider.kind, reference: reference.kind });

  async function superadmin(req, res) {
    const auth = await authorize(req, res);
    if (!auth) return;
    if (!isSuperadmin(auth.who.email)) return void send(res, 403, { error: 'not allowed' });
    return auth;
  }
  // The tenants to pick from: those the provider can list, the operator's own and those already switched. Any other
  // tenant id can be typed.
  const adminView = (auth, tenantId) => {
    const names = new Map(modules.switchedTenants().map((id) => [id, id]));
    for (const t of [...(provider.directory?.() ?? []), ...auth.who.tenants]) names.set(t.tenantId, t.name);
    return { ...modules.view(tenantId), tenants: [...names].map(([id, name]) => ({ tenantId: id, name })).sort((a, b) => a.tenantId.localeCompare(b.tenantId)) };
  };

  async function api(req, res, url) {
    const path = url.pathname;
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return send(res, 403, { error: 'cross-site or non-JSON request refused' });
      if (path === '/api/shell/login') {
        const { email, password } = await readJson(req);
        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password || email.length > 254 || password.length > 1024) return send(res, 400, { error: 'email and password required' });
        const ip = req.socket.remoteAddress ?? '';
        const key = `${ip}|${email.trim().toLowerCase()}`;
        if (rateLimit.blocked(key) || ipLimit.blocked(ip)) return send(res, 429, { error: 'too many attempts' }, { 'retry-after': '300' });
        // Counted before the provider is asked: parallel attempts cannot all pass the check above.
        rateLimit.fail(key);
        ipLimit.fail(ip);
        let signed;
        try { signed = await provider.signIn(email.trim(), password); }
        catch (e) { rateLimit.release(key); ipLimit.release(ip); throw e; }
        if (!signed) return send(res, 401, { error: 'invalid credentials' });
        rateLimit.reset(key);
        ipLimit.release(ip);
        const previous = store.get(sessionId(req), { touch: false });
        if (previous) store.drop(previous.id);
        const session = store.create(signed);
        const who = await provider.describe(session.credential);
        session.tenantId = who?.tenants[0]?.tenantId;
        return send(res, 200, { ok: true }, { 'set-cookie': cookie(session.id, Math.ceil((session.expiresAt - Date.now()) / 1000)) });
      }
      if (path === '/api/shell/logout') {
        await readJson(req);
        const session = store.get(sessionId(req), { touch: false });
        if (session) {
          // Not ended at the provider: the session may still live, so it stays and the sign-out can be retried.
          if (!(await provider.signOut(session.credential))) return send(res, 502, { error: 'sign-out failed' });
          store.delete(session.id);
        }
        return send(res, 200, { ok: true }, { 'set-cookie': cookie('', 0) });
      }
      if (path === '/api/shell/tenant') {
        const { tenantId } = await readJson(req);
        const auth = await authorize(req, res);
        if (!auth) return;
        const tenant = auth.who.tenants.find((t) => t.tenantId === tenantId);
        if (!tenant) return send(res, 403, { error: 'not a member of that tenant' });
        auth.session.tenantId = tenant.tenantId;
        store.newContext(auth.session);
        return send(res, 200, contextBody({ ...auth, tenant }));
      }
      if (path === '/api/shell/admin/modules') {
        // The body first: the session is checked when the change is applied, not before a slow body arrives.
        const { revision, moduleId, tenantId, enabled } = await readJson(req);
        const auth = await superadmin(req, res);
        if (!auth) return;
        if (!Number.isInteger(revision) || typeof enabled !== 'boolean' || typeof moduleId !== 'string' || !(tenantId === null || (typeof tenantId === 'string' && TENANT.test(tenantId)))) return send(res, 400, { error: 'revision, moduleId, tenantId and enabled required' });
        if (!modules.has(moduleId)) return send(res, 404, { error: 'unknown module' });
        try { modules.set({ revision, moduleId, tenantId, enabled, actor: auth.who.email }); }
        catch (e) { if (e instanceof Conflict) return send(res, 409, { error: e.message }); throw e; }
        return send(res, 200, adminView(auth, tenantId));
      }
      return send(res, 404, { error: 'not found' });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });

    if (path === '/api/shell/context') {
      // Without a session it still says where identity and data come from: the sign-in page must label examples.
      if (!store.get(sessionId(req), { touch: false })) return send(res, 401, { error: 'no session', sources: sources() }, { 'set-cookie': cookie('', 0) });
      const auth = await authorize(req, res, { touch: req.headers['x-gi-peek'] !== '1' });
      return auth && send(res, 200, contextBody(auth));
    }
    if (path === '/api/shell/admin/modules') {
      const auth = await superadmin(req, res);
      if (!auth) return;
      const tenantId = url.searchParams.get('tenant');
      if (tenantId !== null && !TENANT.test(tenantId)) return send(res, 400, { error: 'invalid tenant' });
      return send(res, 200, adminView(auth, tenantId));
    }
    if (path === '/api/shell/admin/audit') {
      const auth = await superadmin(req, res);
      return auth && send(res, 200, { entries: modules.audit() });
    }
    let m = /^\/api\/shell\/themes\/([^/]+)\/(.+)$/.exec(path);
    if (m) {
      const [, tenantId, rest] = m;
      // Membership is read again here too: the guarantee does not rest on each provider remembering it.
      const auth = await authorize(req, res);
      if (!auth) return;
      const { session } = auth;
      if (!TENANT.test(tenantId) || !THEME_PATH.test(rest)) return send(res, 404, { error: 'not found' });
      if (tenantId !== session.tenantId) return send(res, 403, { error: 'not the active tenant' });
      const t = await provider.theme(session.credential, tenantId, rest);
      if (t.status !== 200) return send(res, t.status, { error: t.status === 404 ? 'not found' : 'theme unavailable' });
      // A theme file never runs as a document of this origin, whatever the upstream sends.
      res.writeHead(200, { ...baseHeaders, 'content-type': t.type, 'content-length': t.body.length, 'cache-control': 'no-store', 'content-security-policy': [t.csp, THEME_CSP].filter(Boolean) });
      return res.end(t.body);
    }
    m = /^\/api\/modules\/([a-z][a-z0-9-]*)(\/.*)$/.exec(path);
    if (m) {
      const [, moduleId, rest] = m;
      const auth = await authorize(req, res);
      if (!auth) return;
      // The page states which context it is showing; data of another one is never mixed into it.
      if (req.headers['x-gi-context'] !== auth.session.contextId) return send(res, 409, { error: 'session context changed' });
      const actions = modules.granted(auth.tenant.tenantId, auth.tenant.role).get(moduleId);
      if (!actions) return send(res, 403, { error: 'module not available' });
      const route = moduleId === 'countries' ? referenceRoute(rest, url.searchParams) : undefined;
      if (!route) return send(res, 404, { error: 'not found' });
      if (!actions.includes(route.action)) return send(res, 403, { error: 'action not allowed' });
      const r = await reference.get(rest, url.searchParams);
      if (r.status !== 200 && r.status !== 404) return send(res, 502, { error: 'reference unavailable' });
      return send(res, r.status, r.body);
    }
    return send(res, 404, { error: 'not found' });
  }

  function staticFile(res, pathname) {
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return send(res, 404, { error: 'not found' }); }
    // Every path without an extension is a page route: the app decides what it shows, the APIs what it may read.
    const page = !extname(rel);
    const file = normalize(join(distDir, page ? 'index.html' : rel));
    if (!file.startsWith(normalize(distDir) + sep) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, { error: 'not found' });
    const body = readFileSync(file);
    const immutable = /[.-][0-9a-f]{12}\.(css|json)$|[.-][A-Z0-9]{8}\.js$/.test(file);
    res.writeHead(200, { ...baseHeaders, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache', 'content-security-policy': CSP });
    res.end(body);
  }

  const server = createServer(async (req, res) => {
    try {
      const host = req.headers.host ?? '';
      // Listens on loopback: any other Host is a DNS-rebinding attempt unless it was explicitly allowed.
      if (!LOOPBACK.test(host) && !allowedHosts.includes(host)) return send(res, 421, { error: 'unexpected host' });
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
      return staticFile(res, url.pathname);
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e?.status) return send(res, e.status, { error: e.message }, { connection: 'close' });
      if (e instanceof Unavailable) { log(`[gi-shell] ${e.message}`); return send(res, 503, { error: 'service unavailable' }); }
      const ref = randomUUID().slice(0, 8);
      log(`[gi-shell ${ref}]`, e);
      return send(res, 500, { error: 'internal error', ref });
    }
  });
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
  const sweep = setInterval(() => store.sweep(), 60_000);
  sweep.unref();
  server.on('close', () => clearInterval(sweep));
  return server;
}

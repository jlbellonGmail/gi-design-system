// Identity providers of the Shell. Both offer the same operations:
//   signIn(email, password)        → { credential, maxAgeSeconds } | null
//   describe(credential, tenantId) → { email, tenants: [{ tenantId, name, role }] } | null (credential no longer valid)
//   signOut(credential)            → true when the provider session ended
//   theme(credential, tenantId, path) → { status, type?, body?, csp? }   path: "active" or "r<n>/<file>"
// `Unavailable` means the provider could not answer: nothing is assumed and the session is kept.
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export class Unavailable extends Error {}

const TYPES = { '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
export const TENANT = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const THEME_PATH = /^(active|r[1-9]\d{0,8}\/[a-z0-9][a-z0-9.-]{0,127}\.(css|json|svg|png))$/;

/** Fictitious users and tenants; their themes are the built fixture brands of @gi/tokens. */
export const FIXTURE_TENANTS = { 'fixture-teal': 'Teal (ejemplo)', 'fixture-sun': 'Sun (ejemplo)', 'fixture-empty': 'Sin módulos (ejemplo)' };
export const FIXTURE_SUPERADMIN = 'superadmin@gi.example';
export const FIXTURE_USERS = {
  [FIXTURE_SUPERADMIN]: { 'fixture-teal': 'viewer' },
  'admin@gi.example': { 'fixture-teal': 'branding-admin', 'fixture-sun': 'viewer', 'fixture-empty': 'viewer' },
  'viewer@sun.example': { 'fixture-sun': 'viewer' },
};

/** Example logos, so the example brands exercise the same asset path as a published one. */
function exampleLogos(dir) {
  const files = new Map(); // "<tenant>/<file>" → bytes
  const assets = new Map(); // tenant → manifest.assets
  for (const scheme of ['light', 'dark']) {
    const tenant = 'fixture-teal';
    const source = join(dir, `${tenant}-${scheme}.svg`);
    if (!existsSync(source)) continue;
    const bytes = readFileSync(source);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const path = `logo-${scheme}.${sha256.slice(0, 12)}.svg`;
    files.set(`${tenant}/${path}`, bytes);
    assets.set(tenant, { ...assets.get(tenant), [`logo/${scheme}`]: { path, mediaType: 'image/svg+xml', sha256, integrity: `sha384-${createHash('sha384').update(bytes).digest('base64')}`, bytes: bytes.length, alt: 'Logo de Teal (ejemplo)' } });
  }
  return { files, assets };
}
const LOGOS = fileURLToPath(new URL('../fixtures/logos', import.meta.url));

export function fixturesProvider({ themesDir, password = randomBytes(12).toString('base64url'), users = FIXTURE_USERS, tenants = FIXTURE_TENANTS, logosDir = LOGOS }) {
  const logos = exampleLogos(logosDir);
  const credentials = new Map(); // credential → email
  const memberships = new Map(Object.entries(users).map(([e, m]) => [e, { ...m }]));
  const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
  return {
    kind: 'fixtures',
    password,
    memberships, // tests revoke through this
    directory: () => Object.entries(tenants).map(([tenantId, name]) => ({ tenantId, name })),
    async signIn(email, pass) {
      if (!memberships.has(email) || !same(pass, password)) return null;
      const credential = randomBytes(24).toString('base64url');
      credentials.set(credential, email);
      return { credential, maxAgeSeconds: 3600 };
    },
    async describe(credential) {
      const email = credentials.get(credential);
      if (!email) return null;
      return { email, tenants: Object.entries(memberships.get(email) ?? {}).map(([tenantId, role]) => ({ tenantId, name: tenants[tenantId] ?? tenantId, role })) };
    },
    async signOut(credential) { credentials.delete(credential); return true; },
    async theme(credential, tenantId, path) {
      const email = credentials.get(credential);
      if (!email || !Object.hasOwn(memberships.get(email) ?? {}, tenantId)) return { status: 403 };
      const index = JSON.parse(readFileSync(join(themesDir, 'index.json'), 'utf8'));
      if (!Object.hasOwn(index, tenantId) || !THEME_PATH.test(path)) return { status: 404 };
      const manifest = index[tenantId].manifest.replace(/^themes\//, '');
      const logo = logos.files.get(`${tenantId}/${path.replace(/^r\d+\//, '')}`);
      if (logo) return { status: 200, type: TYPES['.svg'], body: logo };
      const file = join(themesDir, path === 'active' ? manifest : join(tenantId, path));
      if (!existsSync(file)) return { status: 404 };
      const assets = logos.assets.get(tenantId);
      const body = assets && file.endsWith('manifest.json') ? Buffer.from(JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), assets })) : readFileSync(file);
      return { status: 200, type: TYPES[extname(file)], body };
    },
  };
}

/**
 * The branding service of DESIGN-03 E3 as identity, membership and theme provider (Supabase Auth behind it). The
 * service's cookie stays on this server; the browser never sees the provider token.
 */
export function brandingProvider({ url, fetchFn = fetch, timeoutMs = 15_000 }) {
  const base = new URL(url);
  const call = async (path, { method = 'GET', credential, tenantId, body } = {}) => {
    const cookie = [credential && `gi_sb_at=${credential}`, tenantId && `gi_sb_tenant=${encodeURIComponent(tenantId)}`].filter(Boolean).join('; ');
    try {
      const r = await fetchFn(new URL(path, base), {
        method, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()) };
    } catch { throw new Unavailable('branding service unreachable'); }
  };
  const json = (r) => { try { return JSON.parse(r.body.toString('utf8')); } catch { throw new Unavailable('branding service answered something that is not JSON'); } };
  return {
    kind: 'branding',
    async signIn(email, password) {
      const r = await call('/api/branding/login', { method: 'POST', body: { email, password } });
      if (r.status === 401) return null;
      const set = r.headers.getSetCookie().find((c) => c.startsWith('gi_sb_at='));
      const credential = set && /^gi_sb_at=([^;]+)/.exec(set)?.[1];
      if (r.status !== 200 || !credential) throw new Unavailable(`sign-in answered ${r.status}`);
      return { credential, maxAgeSeconds: Number(/Max-Age=(\d+)/i.exec(set)?.[1] ?? 0) };
    },
    async describe(credential, tenantId) {
      const r = await call('/api/branding/session', { credential, tenantId });
      if (r.status === 401) return null;
      const b = r.status === 200 ? json(r) : undefined;
      if (b?.backend !== 'supabase' || typeof b.email !== 'string' || !Array.isArray(b.memberships)) throw new Unavailable(`session answered ${r.status}`);
      return { email: b.email, tenants: b.memberships.filter((m) => TENANT.test(m?.tenantId ?? '')).map((m) => ({ tenantId: m.tenantId, name: typeof m.name === 'string' ? m.name : m.tenantId, role: String(m.role) })) };
    },
    async signOut(credential) {
      return (await call('/api/branding/logout', { method: 'POST', credential, body: {} })).status === 200;
    },
    async theme(credential, tenantId, path) {
      if (!TENANT.test(tenantId) || !THEME_PATH.test(path)) return { status: 404 };
      const r = await call(`/api/themes/${tenantId}/${path}`, { credential, tenantId });
      if (r.status !== 200) return { status: [401, 403, 404].includes(r.status) ? r.status : 502 };
      return { status: 200, type: r.headers.get('content-type') ?? 'application/octet-stream', body: r.body, csp: r.headers.get('content-security-policy') ?? undefined };
    },
  };
}

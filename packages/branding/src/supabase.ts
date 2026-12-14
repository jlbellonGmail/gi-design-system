// Supabase backend: Auth (GoTrue) verifies the end user's session, Postgres enforces tenant + membership through
// row level security (migrations/supabase), and Storage keeps tenant logos under its own membership policies.
// No Supabase SDK: plain HTTP to the documented Auth and Storage endpoints, and any node-postgres-like pool.
import type { AssetMediaType } from './assets.ts';
import { ACCESS_TOKEN_SETTING, type SqlClient, type SqlTx } from './postgres.ts';
import type { AssetBlobStore } from './service.ts';

export interface SupabaseConfig { url: string; publishableKey: string }
/** `sessionId`: the Auth session the token belongs to (its session_id claim), present only once Auth accepted it. */
export interface SupabaseUser { id: string; email: string | null; sessionId?: string }

/** The session_id claim of an access token, read only after Auth accepted that token (no local trust in it). */
function sessionIdOf(accessToken: string): string | undefined {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as { session_id?: unknown };
    return typeof payload.session_id === 'string' && /^[0-9a-f-]{36}$/i.test(payload.session_id) ? payload.session_id : undefined;
  } catch { return undefined; }
}

const json = { 'content-type': 'application/json' };

/** The user behind an access token, asked to Supabase Auth itself (no local trust in the token). */
export async function supabaseUser(cfg: SupabaseConfig, accessToken: string): Promise<SupabaseUser | undefined> {
  const r = await fetch(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.publishableKey, authorization: `Bearer ${accessToken}` } });
  if (r.status === 401 || r.status === 403) return undefined;
  if (!r.ok) throw new Error(`Supabase Auth ${r.status}`);
  const u = (await r.json()) as { id?: unknown; email?: unknown };
  if (typeof u.id !== 'string') return undefined;
  const sessionId = sessionIdOf(accessToken);
  return { id: u.id, email: typeof u.email === 'string' ? u.email : null, ...(sessionId ? { sessionId } : {}) };
}

/** Password sign-in (Auth token endpoint). Returns the session or undefined for bad credentials. */
export async function supabaseSignIn(cfg: SupabaseConfig, email: string, password: string): Promise<{ accessToken: string; refreshToken: string; expiresIn: number } | undefined> {
  const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { ...json, apikey: cfg.publishableKey }, body: JSON.stringify({ email, password }) });
  if (r.status === 400 || r.status === 401) return undefined;
  if (!r.ok) throw new Error(`Supabase Auth ${r.status}`);
  const s = (await r.json()) as { access_token: string; refresh_token: string; expires_in: number };
  return { accessToken: s.access_token, refreshToken: s.refresh_token, expiresIn: s.expires_in };
}

/**
 * Ends the token's Auth session (scope local: only this one); with gi-core/006 that also ends its database access.
 * True only when the session is over: 2xx (ended now) or 403 (observed on gi-dev and locally for a repeated logout of
 * an ended session; other causes of a 403 were not measured). Anything else is a failure, 401 included (an expired token, but also a rejected apikey), and
 * so is no answer: the caller keeps the token so the logout can be retried. An expired token does not linger: the
 * pilot's cookie lives exactly as long as the token (Max-Age = expires_in).
 */
export async function supabaseSignOut(cfg: SupabaseConfig, accessToken: string): Promise<boolean> {
  const r = await fetch(`${cfg.url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: cfg.publishableKey, authorization: `Bearer ${accessToken}` } });
  return r.ok || r.status === 403;
}

/**
 * Claims for request.jwt.claims: what auth.uid() and the policies read. Built only from a verified user. The GI core
 * variant (migration gi-core/006) binds the identity to session_id: without a live Auth session of that same user
 * the database grants nothing.
 */
export const supabaseClaims = (u: SupabaseUser) => ({ sub: u.id, role: 'authenticated', ...(u.email ? { email: u.email } : {}), ...(u.sessionId ? { session_id: u.sessionId } : {}) });

export interface Membership { tenantId: string; role: 'branding-admin' | 'viewer'; name?: string }

/**
 * The user's tenant memberships, read under row level security as that user. Without `schema`, from
 * gi_tenant_member (migrations/supabase); with it, from `<schema>.my_memberships()`, which derives them from the
 * existing GI core module (migrations/gi-core) and also gives the tenant's display name. `role`: the database role
 * the read runs as, `authenticated` by default; the GI core variant uses GI_BRANDING_RUNTIME_ROLE. `accessToken`: the
 * user's token, which the GI core variant (gi-core/008) verifies with Auth and takes the identity from.
 */
export async function supabaseMemberships(db: SqlClient, u: SupabaseUser, options: { schema?: string; role?: string; accessToken?: string } = {}): Promise<Membership[]> {
  if (options.schema !== undefined && !/^[a-z_][a-z0-9_]*$/.test(options.schema)) throw new Error('invalid schema');
  const role = options.role ?? 'authenticated';
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error('invalid role');
  return db.transaction(async (q) => {
    await q.query('select set_config($1, $2, true)', ['request.jwt.claims', JSON.stringify(supabaseClaims(u))]);
    if (options.accessToken) await q.query('select set_config($1, $2, true)', [ACCESS_TOKEN_SETTING, options.accessToken]);
    await q.query(`set local role ${role}`);
    if (options.schema) {
      const r = await q.query<{ tenant_id: string; role: Membership['role']; tenant_name: string }>(`select tenant_id, role, tenant_name from ${options.schema}.my_memberships()`);
      return r.rows.map((x) => ({ tenantId: x.tenant_id, role: x.role, name: x.tenant_name }));
    }
    const r = await q.query<{ tenant_id: string; role: Membership['role'] }>('select tenant_id, role from gi_tenant_member order by tenant_id');
    return r.rows.map((x) => ({ tenantId: x.tenant_id, role: x.role }));
  });
}

/** Logos in the private bucket, read and written with the end user's own token: Storage policies decide. */
export function supabaseStorageBlobs(cfg: SupabaseConfig, accessToken: string, bucket = 'gi-tenant-assets'): AssetBlobStore {
  const headers = { apikey: cfg.publishableKey, authorization: `Bearer ${accessToken}` };
  const objectPath = (tenantId: string, assetId: string, mediaType: AssetMediaType) => `${tenantId}/${assetId}.${mediaType === 'image/png' ? 'png' : 'svg'}`;
  return {
    async put(tenantId, assetId, mediaType, bytes) {
      const path = objectPath(tenantId, assetId, mediaType);
      const r = await fetch(`${cfg.url}/storage/v1/object/${bucket}/${path}`, { method: 'POST', headers: { ...headers, 'content-type': mediaType, 'x-upsert': 'false' }, body: bytes as BodyInit });
      // Content-addressed: the object already existing under its hash is success (the reader re-checks the hash).
      if (!r.ok && !(r.status === 409 || (r.status === 400 && /duplicate|already exists/i.test(await r.text())))) throw new Error(`Supabase Storage upload ${r.status}`);
      return path;
    },
    async get(_tenantId, storagePath) {
      const r = await fetch(`${cfg.url}/storage/v1/object/authenticated/${bucket}/${storagePath}`, { headers });
      if (r.status === 400 || r.status === 404) return undefined;
      if (!r.ok) throw new Error(`Supabase Storage read ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    },
  };
}

interface PgClientLike { query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>; release(): void }
interface PgPoolLike { query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>; connect(): Promise<PgClientLike> }

/** Adapts a node-postgres Pool to the repository's SqlClient (one pooled connection per transaction). */
export function supabasePgClient(pool: PgPoolLike): SqlClient {
  const wrap = (c: { query: PgPoolLike['query'] }): SqlTx => ({
    async query(sql, params) { const r = await c.query(sql, params); return { rows: r.rows, affectedRows: r.rowCount ?? undefined }; },
  });
  return {
    ...wrap(pool),
    async transaction(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn(wrap(c));
        await c.query('commit');
        return out;
      } catch (e) {
        await c.query('rollback').catch(() => undefined);
        throw e;
      } finally {
        c.release();
      }
    },
  };
}

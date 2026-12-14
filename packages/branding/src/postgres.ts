// Postgres adapter. Each operation runs in a transaction as the non-privileged role gi_branding_app with
// app.tenant_id set transaction-locally, so row level security (migrations/001) isolates tenants in the database,
// independently of the service checks. Works with PGlite (tests, local) and any client exposing the same shape.
import { ConflictError, type BrandingRepository, type Draft, type Pointer, type Revision, type StoredArtifact, type StoredAsset, type TenantTx } from './repository.ts';

/** SQLSTATE 23505 (unique_violation): a concurrent transaction won the same revision or first activation. */
const isUniqueViolation = (e: unknown) => (e as { code?: unknown } | null)?.code === '23505';

export interface SqlTx { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; affectedRows?: number }> }
export interface SqlClient extends SqlTx { transaction<T>(fn: (tx: SqlTx) => Promise<T>): Promise<T> }

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

/** Transaction setting with the end user's access token: the GI core variant verifies it with Auth (gi-core/008). */
export const ACCESS_TOKEN_SETTING = 'gi_branding.access_token';

/**
 * `role`: database role each transaction runs as. `jwtClaims`: on Supabase, the verified claims of the end user's
 * session, set as request.jwt.claims so auth.uid() and the membership policies (migrations/supabase) apply to it.
 * `accessToken`: the end user's access token, set as gi_branding.access_token; the GI core variant (gi-core/008)
 * takes the identity only from it, after Supabase Auth verified it.
 * `schema`: where the branding tables live when it is not the default search_path (gi_branding in the GI core
 * variant); set transaction-locally, so a pooled connection never keeps it.
 */
export function postgresRepository(db: SqlClient, options: { role?: string; jwtClaims?: Record<string, unknown>; schema?: string; accessToken?: string } = {}): BrandingRepository {
  const role = options.role ?? 'gi_branding_app';
  if (!IDENTIFIER.test(role)) throw new Error('invalid role');
  if (options.schema !== undefined && !IDENTIFIER.test(options.schema)) throw new Error('invalid schema');
  const claims = options.jwtClaims ? JSON.stringify(options.jwtClaims) : undefined;
  return {
    withTenant(tenantId, fn) {
      return db.transaction(async (q) => {
        await q.query('select set_config($1, $2, true)', ['app.tenant_id', tenantId]);
        if (claims) await q.query('select set_config($1, $2, true)', ['request.jwt.claims', claims]);
        if (options.accessToken) await q.query('select set_config($1, $2, true)', [ACCESS_TOKEN_SETTING, options.accessToken]);
        if (options.schema) await q.query(`set local search_path to ${options.schema}`);
        await q.query(`set local role ${role}`);
        const tx: TenantTx = {
          async saveDraft(d: Draft) {
            await q.query(`insert into theme_draft (id, tenant_id, spec, created_by) values ($1, $2, $3, $4)
              on conflict (id) do update set spec = excluded.spec, updated_at = now()`, [d.id, d.tenantId, JSON.stringify(d.spec), d.createdBy]);
          },
          async getDraft(id) {
            const r = await q.query<{ id: string; tenant_id: string; spec: Draft['spec']; created_by: string }>('select id, tenant_id, spec, created_by from theme_draft where id = $1', [id]);
            const x = r.rows[0];
            return x && { id: x.id, tenantId: x.tenant_id, spec: x.spec, createdBy: x.created_by };
          },
          async nextRevision() {
            const r = await q.query<{ n: number }>('select coalesce(max(revision), 0) + 1 as n from theme_revision');
            return Number(r.rows[0]!.n);
          },
          async insertRevision(rev: Revision, arts: StoredArtifact[]) {
            try {
              await q.query(`insert into theme_revision (tenant_id, revision, schema_version, token_version, spec_json, manifest, manifest_hash, created_by)
                values ($1, $2, $3, $4, $5, $6, $7, $8)`, [rev.tenantId, rev.revision, rev.spec.schemaVersion, rev.manifest.tokenVersion, JSON.stringify(rev.spec), JSON.stringify(rev.manifest), rev.manifest.contentHash, rev.createdBy]);
            } catch (e) {
              if (isUniqueViolation(e)) throw new ConflictError('revision exists');
              throw e;
            }
            for (const a of arts) {
              await q.query('insert into theme_artifact (tenant_id, revision, path, media_type, sha256, bytes, content) values ($1, $2, $3, $4, $5, $6, $7)',
                [rev.tenantId, rev.revision, a.path, a.mediaType, a.sha256, a.bytes, a.content]);
            }
          },
          async getRevision(n) {
            const r = await q.query<{ tenant_id: string; revision: number; spec_json: Revision['spec']; manifest: Revision['manifest']; created_by: string }>('select tenant_id, revision, spec_json, manifest, created_by from theme_revision where revision = $1', [n]);
            const x = r.rows[0];
            return x && { tenantId: x.tenant_id, revision: x.revision, spec: x.spec_json, manifest: x.manifest, createdBy: x.created_by };
          },
          async listRevisions() {
            const r = await q.query<{ revision: number; manifest_hash: string; created_by: string }>('select revision, manifest_hash, created_by from theme_revision order by revision');
            return r.rows.map((x) => ({ revision: x.revision, manifestHash: x.manifest_hash, createdBy: x.created_by }));
          },
          async getArtifact(n, path) {
            const r = await q.query<StoredArtifact & { media_type: string }>('select path, media_type, sha256, bytes, content from theme_artifact where revision = $1 and path = $2', [n, path]);
            const x = r.rows[0];
            return x && { path: x.path, mediaType: x.media_type, sha256: x.sha256, bytes: x.bytes, content: x.content };
          },
          async getPointer() {
            const r = await q.query<{ tenant_id: string; active_revision: number; previous_revision: number | null }>('select tenant_id, active_revision, previous_revision from tenant_theme_pointer');
            const x = r.rows[0];
            return x && { tenantId: x.tenant_id, activeRevision: x.active_revision, previousRevision: x.previous_revision };
          },
          async setPointer(next, expected, actor): Promise<Pointer> {
            // Compare-and-set: the row is locked and the expected active revision checked in the same statement.
            const cur = await q.query<{ active_revision: number }>('select active_revision from tenant_theme_pointer for update');
            const active = cur.rows[0]?.active_revision ?? null;
            if (active !== expected) throw new ConflictError(`expected ${expected}, active ${active}`);
            if (active === null) {
              try {
                await q.query('insert into tenant_theme_pointer (tenant_id, active_revision, previous_revision, updated_by) values ($1, $2, null, $3)', [tenantId, next, actor]);
              } catch (e) {
                if (isUniqueViolation(e)) throw new ConflictError('first activation raced');
                throw e;
              }
            } else {
              await q.query('update tenant_theme_pointer set active_revision = $1, previous_revision = $2, updated_by = $3, updated_at = now() where active_revision = $2', [next, active, actor]);
            }
            return { tenantId, activeRevision: next, previousRevision: active };
          },
          async audit(e) {
            await q.query('insert into theme_audit (tenant_id, actor, action, revision, detail) values ($1, $2, $3, $4, $5)', [e.tenantId, e.actor, e.action, e.revision, JSON.stringify(e.detail)]);
          },
          async putAsset(a) {
            await q.query(`insert into theme_asset (tenant_id, asset_id, media_type, bytes, content, storage_path, created_by) values ($1, $2, $3, $4, $5, $6, $7)
              on conflict (tenant_id, asset_id) do nothing`, [tenantId, a.assetId, a.mediaType, a.bytes, a.content ?? null, a.storagePath ?? null, a.createdBy]);
          },
          async getAsset(id) {
            const r = await q.query<{ asset_id: string; media_type: StoredAsset['mediaType']; bytes: number; content: Uint8Array | null; storage_path: string | null; created_by: string }>('select asset_id, media_type, bytes, content, storage_path, created_by from theme_asset where asset_id = $1', [id]);
            const x = r.rows[0];
            return x && { assetId: x.asset_id, mediaType: x.media_type, bytes: x.bytes, ...(x.content ? { content: new Uint8Array(x.content) } : {}), ...(x.storage_path ? { storagePath: x.storage_path } : {}), createdBy: x.created_by };
          },
          async listAudit() {
            const r = await q.query<{ tenant_id: string; actor: string; action: never; revision: number | null; detail: Record<string, unknown> }>('select tenant_id, actor, action, revision, detail from theme_audit order by id');
            return r.rows.map((x) => ({ tenantId: x.tenant_id, actor: x.actor, action: x.action, revision: x.revision, detail: x.detail }));
          },
        };
        return fn(tx);
      });
    },
  };
}

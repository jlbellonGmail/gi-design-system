// Branding service (DESIGN-03 §9): draft → validation/preview → compilation → immutable artifacts →
// atomic activation of the published revision; rollback moves the pointer without regenerating anything. What is
// served, activated or rolled back to is verified again here against its spec and the gates (verifyRevision).
// Authorization comes from the caller's authorized session (actor); tenantId in a spec must match it.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import type { Ajv as AjvType, ValidateFunction } from 'ajv';
import { stableStringify, type JsonValue } from '@gi/dtcg';
import { compileTheme, type Catalog, type CompileResult, type ThemeError, type ThemeManifestV1 } from '@gi/theme-build';
import { checkAsset, type AssetMediaType } from './assets.ts';
import { brandDocument, type ThemeSpecV1 } from './generate.ts';
import { ConflictError, type AuditEntry, type BrandingRepository, type Revision, type StoredArtifact, type TenantTx } from './repository.ts';

export interface Actor { userId: string; tenantId: string; roles: readonly string[] }
export const ADMIN_ROLE = 'branding-admin';
export const RESERVED_TENANTS: ReadonlySet<string> = new Set(['gi']);

export type BrandingErrorCode = 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_SPEC' | 'INVALID_ASSET' | 'VERSION_INCOMPATIBLE' | 'REVISION_CONFLICT' | 'COMPILE_FAILED';
export class BrandingError extends Error {
  readonly code: BrandingErrorCode;
  readonly details: readonly (ThemeError | { path: string; message: string })[];
  constructor(code: BrandingErrorCode, message: string, details: BrandingError['details'] = []) {
    super(`${code}: ${message}`);
    this.name = 'BrandingError';
    this.code = code;
    this.details = details;
  }
}

export interface PreviewResult { ok: boolean; errors: ThemeError[]; contrast: CompileResult['contrast']; manifest?: ThemeManifestV1; files: Record<string, string> }

/**
 * External store for asset bytes (Supabase Storage). Without one, bytes are stored inline in the repository.
 * `put` returns the storage path; storing the same content twice must succeed (content addressing).
 */
export interface AssetBlobStore {
  put(tenantId: string, assetId: string, mediaType: AssetMediaType, bytes: Uint8Array): Promise<string>;
  get(tenantId: string, storagePath: string): Promise<Uint8Array | undefined>;
}

export interface BrandingServiceOptions {
  repository: BrandingRepository;
  catalog: Catalog;
  blobs?: AssetBlobStore;
  newId?: () => string;
  /** Told about every published revision that is withheld because it does not verify (see `verifyRevision`). */
  onUnverified?: (tenantId: string, revision: number, reason: string) => void;
}

// One compiled validator per schema: a service is cheap to create per request (Supabase: per-user repository).
const validators = new WeakMap<object, ValidateFunction>();
const LOGO_KEYS = [['logoLightAssetId', 'logo/light'], ['logoDarkAssetId', 'logo/dark']] as const;
const sha256 = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
// Verdicts on stored revisions, per catalog, keyed by the exact stored row (tenant, revision, spec and manifest).
// Rows are immutable, so a verdict holds for the row; bounded so forged rows cannot grow it without limit.
const verdicts = new WeakMap<object, Map<string, string | true>>();
const VERDICTS_MAX = 512;

export function createBrandingService({ repository, catalog, blobs, newId = () => crypto.randomUUID(), onUnverified }: BrandingServiceOptions) {
  let validate = validators.get(catalog.contracts.themeSpecSchema);
  if (!validate) {
    const require = createRequire(import.meta.url);
    const Ajv2020 = require('ajv/dist/2020.js').default as new (o: object) => AjvType;
    validate = new Ajv2020({ allErrors: true, strictRequired: false }).compile(catalog.contracts.themeSpecSchema);
    validators.set(catalog.contracts.themeSpecSchema, validate);
  }
  const validateSpec = validate;

  const can = (actor: Actor, tenantId: string, write: boolean) => {
    if (actor.tenantId !== tenantId) throw new BrandingError('FORBIDDEN', 'tenant outside the authorized session');
    if (write && !actor.roles.includes(ADMIN_ROLE)) throw new BrandingError('FORBIDDEN', `role ${ADMIN_ROLE} required`);
  };
  const checkSpec = (actor: Actor, spec: unknown): ThemeSpecV1 => {
    // Authorization first: callers without the role get no feedback about the spec.
    if (!actor.roles.includes(ADMIN_ROLE)) throw new BrandingError('FORBIDDEN', `role ${ADMIN_ROLE} required`);
    if (!validateSpec(spec)) throw new BrandingError('INVALID_SPEC', 'spec does not match ThemeSpecV1', (validateSpec.errors ?? []).map((e) => ({ path: e.instancePath || '/', message: e.message ?? '' })));
    const s = spec as ThemeSpecV1;
    can(actor, s.tenantId, true);
    // 'gi' names the GI base bundle ([data-gi-theme="gi"]); a tenant with that id would share its scope selector.
    if (RESERVED_TENANTS.has(s.tenantId)) throw new BrandingError('INVALID_SPEC', `tenant id ${s.tenantId} is reserved`);
    if (s.baseTokenVersion !== catalog.tokenVersion) throw new BrandingError('VERSION_INCOMPATIBLE', `baseTokenVersion ${s.baseTokenVersion} ≠ catalog ${catalog.tokenVersion}`);
    return s;
  };
  /** Bytes of an asset of the transaction's tenant, re-hashed: a blob changed behind the database is refused. */
  const assetBytes = async (tx: TenantTx, tenantId: string, assetId: string): Promise<{ content: Uint8Array; mediaType: AssetMediaType } | undefined> => {
    const a = await tx.getAsset(assetId);
    if (!a) return undefined;
    const content = a.content ?? (a.storagePath && blobs ? await blobs.get(tenantId, a.storagePath) : undefined);
    if (!content || sha256(content) !== a.assetId) throw new BrandingError('INVALID_ASSET', `asset ${assetId} is unavailable or does not match its hash`);
    return { content, mediaType: a.mediaType };
  };
  /** Logos a spec references must be assets of the same tenant (row level security hides other tenants' assets). */
  const specAssets = async (tx: TenantTx, spec: ThemeSpecV1) => {
    const out: Partial<Record<'logo/light' | 'logo/dark', { content: Uint8Array; mediaType: AssetMediaType; alt: string }>> = {};
    for (const [field, key] of LOGO_KEYS) {
      const id = spec.brand[field];
      if (id === undefined) continue;
      const a = await assetBytes(tx, spec.tenantId, id);
      if (!a) throw new BrandingError('INVALID_SPEC', `asset ${id} does not exist for tenant ${spec.tenantId}`, [{ path: `/brand/${field}`, message: 'unknown asset' }]);
      out[key] = { ...a, alt: `Logo de ${spec.brand.displayName ?? spec.tenantId}` };
    }
    return out;
  };
  const compile = async (tx: TenantTx, spec: ThemeSpecV1, revision: number) =>
    compileTheme({ catalog, tenantId: spec.tenantId, revision, brand: brandDocument(spec), status: 'tenant', defaults: spec.defaults, assets: await specAssets(tx, spec) });

  /**
   * A published revision is served, activated or rolled back to only if it is exactly what this service publishes:
   * its stored spec is a valid spec of the tenant and revision, and compiling it again passes every gate (contrast
   * included) and gives the stored manifest and, byte for byte, the stored artifacts. The database cannot compile, so
   * a revision written there directly (bypassing publish) is withheld here, whoever wrote it. Returns true or the
   * reason it does not verify.
   */
  const verifyRevision = async (tx: TenantTx, tenantId: string, rev: Revision): Promise<true | string> => {
    let cache = verdicts.get(catalog);
    if (!cache) verdicts.set(catalog, (cache = new Map()));
    const key = sha256(stableStringify({ tenantId, revision: rev.revision, spec: rev.spec, manifest: rev.manifest } as unknown as JsonValue));
    const known = cache.get(key);
    if (known !== undefined) return known;
    const verdict = await (async (): Promise<true | string> => {
      const spec = rev.spec;
      if (!validateSpec(spec)) return 'stored spec is not a ThemeSpecV1';
      if (spec.tenantId !== tenantId || rev.tenantId !== tenantId || spec.revision !== rev.revision) return 'spec names another tenant or revision';
      if (RESERVED_TENANTS.has(spec.tenantId)) return 'reserved tenant';
      if (spec.baseTokenVersion !== catalog.tokenVersion) return `baseTokenVersion ${spec.baseTokenVersion} ≠ catalog ${catalog.tokenVersion}`;
      const r = await compile(tx, spec, rev.revision).catch((e: unknown) => (e instanceof BrandingError ? e : Promise.reject(e)));
      if (r instanceof BrandingError) return r.message;
      if (!r.ok || !r.manifest) return `does not pass the gates: ${[...new Set(r.errors.map((e) => e.code))].join(', ')}`;
      if (stableStringify(r.manifest as unknown as JsonValue) !== stableStringify(rev.manifest as unknown as JsonValue)) return 'stored manifest differs from the compiled one';
      for (const a of Object.values(r.manifest.artifacts)) {
        const stored = await tx.getArtifact(rev.revision, a.path);
        if (!stored || stored.content !== r.files.get(a.path) || stored.sha256 !== a.sha256 || stored.mediaType !== a.mediaType) return `artifact ${a.path} differs from the compiled one`;
      }
      return true;
    })();
    if (cache.size >= VERDICTS_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, verdict);
    return verdict;
  };
  /** The revision if it verifies; otherwise undefined, and the owner of the service is told why. */
  const servable = async (tx: TenantTx, tenantId: string, revision: number): Promise<Revision | undefined> => {
    const rev = await tx.getRevision(revision);
    if (!rev) return undefined;
    const v = await verifyRevision(tx, tenantId, rev);
    if (v === true) return rev;
    onUnverified?.(tenantId, revision, v);
    return undefined;
  };

  return {
    /** Saves (creates or replaces) a draft. Drafts are never served to end users. */
    async saveDraft(actor: Actor, spec: unknown, draftId?: string): Promise<{ draftId: string }> {
      const s = checkSpec(actor, spec);
      const id = draftId ?? newId();
      await repository.withTenant(s.tenantId, async (tx) => {
        const existing = draftId ? await tx.getDraft(draftId) : undefined;
        if (draftId && !existing) throw new BrandingError('NOT_FOUND', 'draft');
        await specAssets(tx, s);
        await tx.saveDraft({ id, tenantId: s.tenantId, spec: s, createdBy: actor.userId });
        await tx.audit({ tenantId: s.tenantId, actor: actor.userId, action: 'draft.save', revision: null, detail: { draftId: id } });
      });
      return { draftId: id };
    },

    /** Compiles a draft without publishing: errors (contrast included) and preview artifacts. */
    async preview(actor: Actor, tenantId: string, draftId: string): Promise<PreviewResult> {
      can(actor, tenantId, true);
      return repository.withTenant(tenantId, async (tx) => {
        const d = await tx.getDraft(draftId);
        if (!d) throw new BrandingError('NOT_FOUND', 'draft');
        const r = await compile(tx, d.spec, await tx.nextRevision());
        await tx.audit({ tenantId, actor: actor.userId, action: 'preview', revision: null, detail: { draftId, ok: r.ok, errors: r.errors.length } });
        return { ok: r.ok, errors: r.errors, contrast: r.contrast, manifest: r.manifest, files: Object.fromEntries(r.files) };
      });
    },

    /**
     * Publishes a draft as the next immutable revision and activates it, atomically. `expectedActive` is the revision
     * the admin saw active (null for the first one); a concurrent change makes this fail with REVISION_CONFLICT.
     */
    async publish(actor: Actor, tenantId: string, draftId: string, expectedActive: number | null): Promise<{ revision: number; manifest: ThemeManifestV1 }> {
      can(actor, tenantId, true);
      try {
        return await repository.withTenant(tenantId, async (tx) => {
          const d = await tx.getDraft(draftId);
          if (!d) throw new BrandingError('NOT_FOUND', 'draft');
          const pointer = await tx.getPointer();
          if ((pointer?.activeRevision ?? null) !== expectedActive) throw new ConflictError(`active is ${pointer?.activeRevision ?? null}`);
          const revision = await tx.nextRevision();
          const spec = { ...d.spec, revision };
          const r = await compile(tx, spec, revision);
          if (!r.ok) throw new BrandingError('COMPILE_FAILED', 'the revision does not pass the gates', r.errors);
          const artifacts: StoredArtifact[] = Object.values(r.manifest!.artifacts).map((a) => ({ path: a.path, mediaType: a.mediaType, sha256: a.sha256, bytes: a.bytes, content: r.files.get(a.path)! }));
          await tx.insertRevision({ tenantId, revision, spec, manifest: r.manifest!, createdBy: actor.userId }, artifacts);
          await tx.setPointer(revision, expectedActive, actor.userId);
          await tx.audit({ tenantId, actor: actor.userId, action: 'publish', revision, detail: { draftId, contentHash: r.manifest!.contentHash } });
          return { revision, manifest: r.manifest! };
        });
      } catch (e) {
        if (e instanceof ConflictError) throw new BrandingError('REVISION_CONFLICT', e.message);
        if (e instanceof BrandingError && e.code === 'COMPILE_FAILED') {
          // The rejection itself is audited outside the failed transaction.
          await repository.withTenant(tenantId, (tx) => tx.audit({ tenantId, actor: actor.userId, action: 'publish.rejected', revision: null, detail: { draftId, codes: [...new Set(e.details.map((x) => ('code' in x ? x.code : 'INVALID_SPEC')))] } }));
        }
        throw e;
      }
    },

    /** Re-activates a previously published revision by moving the pointer; nothing is regenerated. */
    async rollback(actor: Actor, tenantId: string, toRevision: number, expectedActive: number): Promise<{ activeRevision: number; previousRevision: number | null }> {
      can(actor, tenantId, true);
      try {
        return await repository.withTenant(tenantId, async (tx) => {
          if (!(await tx.getRevision(toRevision))) throw new BrandingError('NOT_FOUND', `revision ${toRevision}`);
          if (!(await servable(tx, tenantId, toRevision))) throw new BrandingError('COMPILE_FAILED', `revision ${toRevision} does not verify against its spec and the gates`);
          const p = await tx.setPointer(toRevision, expectedActive, actor.userId);
          await tx.audit({ tenantId, actor: actor.userId, action: 'rollback', revision: toRevision, detail: { from: expectedActive } });
          return { activeRevision: p.activeRevision, previousRevision: p.previousRevision };
        });
      } catch (e) {
        if (e instanceof ConflictError) throw new BrandingError('REVISION_CONFLICT', e.message);
        throw e;
      }
    },

    /** Active manifest for a user of the tenant (read access, no admin role needed). */
    async active(actor: Actor, tenantId: string): Promise<{ revision: number; manifest: ThemeManifestV1 } | undefined> {
      can(actor, tenantId, false);
      return repository.withTenant(tenantId, async (tx) => {
        const p = await tx.getPointer();
        if (!p) return undefined;
        // An active revision that does not verify is withheld: the consumer falls back to the GI base theme.
        const r = await servable(tx, tenantId, p.activeRevision);
        return r && { revision: r.revision, manifest: r.manifest };
      });
    },

    /** Immutable artifact of a published revision of the actor's tenant. */
    async artifact(actor: Actor, tenantId: string, revision: number, path: string): Promise<StoredArtifact | undefined> {
      can(actor, tenantId, false);
      return repository.withTenant(tenantId, async (tx) => {
        const r = await servable(tx, tenantId, revision);
        const entry = Object.values(r?.manifest.artifacts ?? {}).find((a) => a.path === path);
        if (!entry) return undefined;
        const stored = await tx.getArtifact(revision, path);
        return stored && sha256(stored.content) === entry.sha256 ? stored : undefined;
      });
    },

    /**
     * Uploads a logo for the tenant. Only provably inert SVG or PNG is accepted (see assets.ts); the id is the
     * SHA-256 of the bytes, so the same file uploaded twice is the same asset.
     */
    async uploadAsset(actor: Actor, tenantId: string, bytes: Uint8Array, mediaType: string): Promise<{ assetId: string; mediaType: AssetMediaType; bytes: number }> {
      can(actor, tenantId, true);
      const c = checkAsset(bytes, mediaType);
      if (!c.ok) throw new BrandingError('INVALID_ASSET', c.reason, [{ path: '/asset', message: c.reason }]);
      const storagePath = blobs ? await blobs.put(tenantId, c.assetId, c.mediaType, bytes) : undefined;
      await repository.withTenant(tenantId, async (tx) => {
        await tx.putAsset({ assetId: c.assetId, mediaType: c.mediaType, bytes: c.bytes, ...(storagePath ? { storagePath } : { content: bytes }), createdBy: actor.userId });
        await tx.audit({ tenantId, actor: actor.userId, action: 'asset.upload', revision: null, detail: { assetId: c.assetId, mediaType: c.mediaType, bytes: c.bytes } });
      });
      return { assetId: c.assetId, mediaType: c.mediaType, bytes: c.bytes };
    },

    /** An asset of a published revision of the actor's tenant, by the path its manifest declares. */
    async revisionAsset(actor: Actor, tenantId: string, revision: number, path: string): Promise<{ mediaType: AssetMediaType; content: Uint8Array } | undefined> {
      can(actor, tenantId, false);
      return repository.withTenant(tenantId, async (tx) => {
        const r = await servable(tx, tenantId, revision);
        const entry = Object.values(r?.manifest.assets ?? {}).find((a) => a.path === path);
        return entry ? assetBytes(tx, tenantId, entry.sha256) : undefined;
      });
    },

    /** A draft-time asset (for the admin's own preview), by id. */
    async draftAsset(actor: Actor, tenantId: string, assetId: string): Promise<{ mediaType: AssetMediaType; content: Uint8Array } | undefined> {
      can(actor, tenantId, true);
      return repository.withTenant(tenantId, (tx) => assetBytes(tx, tenantId, assetId));
    },

    async history(actor: Actor, tenantId: string): Promise<{ revisions: { revision: number; manifestHash: string; createdBy: string }[]; pointer: { activeRevision: number; previousRevision: number | null } | undefined; audit: AuditEntry[] }> {
      can(actor, tenantId, true);
      return repository.withTenant(tenantId, async (tx) => ({ revisions: await tx.listRevisions(), pointer: await tx.getPointer(), audit: await tx.listAudit() }));
    },
  };
}
export type BrandingService = ReturnType<typeof createBrandingService>;

// Branding service (DESIGN-03 §9): draft → validation/preview → compilation → immutable artifacts →
// atomic activation of the published revision; rollback moves the pointer without regenerating anything.
// Authorization comes from the caller's authorized session (actor); tenantId in a spec must match it.
import { createRequire } from 'node:module';
import type { Ajv as AjvType, ValidateFunction } from 'ajv';
import { compileTheme, type Catalog, type CompileResult, type ThemeError, type ThemeManifestV1 } from '@gi/theme-build';
import { brandDocument, type ThemeSpecV1 } from './generate.ts';
import { ConflictError, type AuditEntry, type BrandingRepository, type StoredArtifact } from './repository.ts';

export interface Actor { userId: string; tenantId: string; roles: readonly string[] }
export const ADMIN_ROLE = 'branding-admin';
export const RESERVED_TENANTS: ReadonlySet<string> = new Set(['gi']);

export type BrandingErrorCode = 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_SPEC' | 'VERSION_INCOMPATIBLE' | 'REVISION_CONFLICT' | 'COMPILE_FAILED';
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

export interface BrandingServiceOptions { repository: BrandingRepository; catalog: Catalog; newId?: () => string }

export function createBrandingService({ repository, catalog, newId = () => crypto.randomUUID() }: BrandingServiceOptions) {
  const require = createRequire(import.meta.url);
  const Ajv2020 = require('ajv/dist/2020.js').default as new (o: object) => AjvType;
  const validate: ValidateFunction = new Ajv2020({ allErrors: true, strictRequired: false }).compile(catalog.contracts.themeSpecSchema);

  const can = (actor: Actor, tenantId: string, write: boolean) => {
    if (actor.tenantId !== tenantId) throw new BrandingError('FORBIDDEN', 'tenant outside the authorized session');
    if (write && !actor.roles.includes(ADMIN_ROLE)) throw new BrandingError('FORBIDDEN', `role ${ADMIN_ROLE} required`);
  };
  const checkSpec = (actor: Actor, spec: unknown): ThemeSpecV1 => {
    // Authorization first: callers without the role get no feedback about the spec.
    if (!actor.roles.includes(ADMIN_ROLE)) throw new BrandingError('FORBIDDEN', `role ${ADMIN_ROLE} required`);
    if (!validate(spec)) throw new BrandingError('INVALID_SPEC', 'spec does not match ThemeSpecV1', (validate.errors ?? []).map((e) => ({ path: e.instancePath || '/', message: e.message ?? '' })));
    const s = spec as ThemeSpecV1;
    can(actor, s.tenantId, true);
    // 'gi' names the GI base bundle ([data-gi-theme="gi"]); a tenant with that id would share its scope selector.
    if (RESERVED_TENANTS.has(s.tenantId)) throw new BrandingError('INVALID_SPEC', `tenant id ${s.tenantId} is reserved`);
    // Logos need tenant-scoped asset storage and ownership checks that do not exist yet: refuse them instead of ignoring them.
    const brand = s.brand as Record<string, unknown>;
    if (brand.logoLightAssetId !== undefined || brand.logoDarkAssetId !== undefined) throw new BrandingError('INVALID_SPEC', 'logos are not supported until tenant asset storage exists', [{ path: '/brand', message: 'logoLightAssetId/logoDarkAssetId not supported yet' }]);
    if (s.baseTokenVersion !== catalog.tokenVersion) throw new BrandingError('VERSION_INCOMPATIBLE', `baseTokenVersion ${s.baseTokenVersion} ≠ catalog ${catalog.tokenVersion}`);
    return s;
  };
  const compile = (spec: ThemeSpecV1, revision: number) =>
    compileTheme({ catalog, tenantId: spec.tenantId, revision, brand: brandDocument(spec), status: 'tenant', defaults: spec.defaults });

  return {
    /** Saves (creates or replaces) a draft. Drafts are never served to end users. */
    async saveDraft(actor: Actor, spec: unknown, draftId?: string): Promise<{ draftId: string }> {
      const s = checkSpec(actor, spec);
      const id = draftId ?? newId();
      await repository.withTenant(s.tenantId, async (tx) => {
        const existing = draftId ? await tx.getDraft(draftId) : undefined;
        if (draftId && !existing) throw new BrandingError('NOT_FOUND', 'draft');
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
        const r = await compile(d.spec, await tx.nextRevision());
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
          const r = await compile(spec, revision);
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
        const r = (await tx.getRevision(p.activeRevision))!;
        return { revision: r.revision, manifest: r.manifest };
      });
    },

    /** Immutable artifact of a published revision of the actor's tenant. */
    async artifact(actor: Actor, tenantId: string, revision: number, path: string): Promise<StoredArtifact | undefined> {
      can(actor, tenantId, false);
      return repository.withTenant(tenantId, (tx) => tx.getArtifact(revision, path));
    },

    async history(actor: Actor, tenantId: string): Promise<{ revisions: { revision: number; manifestHash: string; createdBy: string }[]; pointer: { activeRevision: number; previousRevision: number | null } | undefined; audit: AuditEntry[] }> {
      can(actor, tenantId, true);
      return repository.withTenant(tenantId, async (tx) => ({ revisions: await tx.listRevisions(), pointer: await tx.getPointer(), audit: await tx.listAudit() }));
    },
  };
}
export type BrandingService = ReturnType<typeof createBrandingService>;

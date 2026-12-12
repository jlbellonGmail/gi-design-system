// Persistence port. Every method is scoped by tenant; implementations must enforce it independently
// (the Postgres adapter through row level security, the memory adapter by construction).
import type { ThemeManifestV1 } from '@gi/theme-build';
import type { ThemeSpecV1 } from './generate.ts';

export interface Draft { id: string; tenantId: string; spec: ThemeSpecV1; createdBy: string }
export interface Revision { tenantId: string; revision: number; spec: ThemeSpecV1; manifest: ThemeManifestV1; createdBy: string }
export interface Pointer { tenantId: string; activeRevision: number; previousRevision: number | null }
export interface StoredArtifact { path: string; mediaType: string; sha256: string; bytes: number; content: string }
/** A tenant brand asset. Bytes live inline (`content`) or in an external blob store (`storagePath`), never both. */
export interface StoredAsset { assetId: string; mediaType: 'image/svg+xml' | 'image/png'; bytes: number; content?: Uint8Array; storagePath?: string; createdBy: string }
export interface AuditEntry { tenantId: string; actor: string; action: 'draft.save' | 'preview' | 'publish' | 'rollback' | 'publish.rejected' | 'asset.upload'; revision: number | null; detail: Record<string, unknown> }

export class ConflictError extends Error { constructor(m: string) { super(m); this.name = 'ConflictError'; } }

/** Operations inside one tenant-scoped transaction. */
export interface TenantTx {
  saveDraft(d: Draft): Promise<void>;
  getDraft(id: string): Promise<Draft | undefined>;
  nextRevision(): Promise<number>;
  insertRevision(r: Revision, artifacts: StoredArtifact[]): Promise<void>;
  getRevision(revision: number): Promise<Revision | undefined>;
  listRevisions(): Promise<{ revision: number; manifestHash: string; createdBy: string }[]>;
  getArtifact(revision: number, path: string): Promise<StoredArtifact | undefined>;
  getPointer(): Promise<Pointer | undefined>;
  /** Compare-and-set of the active revision; throws ConflictError when `expected` is stale. */
  setPointer(next: number, expected: number | null, actor: string): Promise<Pointer>;
  audit(e: AuditEntry): Promise<void>;
  listAudit(): Promise<AuditEntry[]>;
  /** Records an asset of this tenant; recording the same asset id again is a no-op (content addressing). */
  putAsset(a: StoredAsset): Promise<void>;
  getAsset(assetId: string): Promise<StoredAsset | undefined>;
}

export interface BrandingRepository {
  /** Runs `fn` atomically with every read and write restricted to `tenantId`. */
  withTenant<T>(tenantId: string, fn: (tx: TenantTx) => Promise<T>): Promise<T>;
}

/** In-memory adapter for tests and local demos. Transactions are serialized per repository and rolled back on error. */
export function memoryRepository(): BrandingRepository {
  type State = { drafts: Map<string, Draft>; revisions: Map<string, Revision>; artifacts: Map<string, StoredArtifact>; pointers: Map<string, Pointer>; audit: AuditEntry[]; assets: Map<string, StoredAsset> };
  let state: State = { drafts: new Map(), revisions: new Map(), artifacts: new Map(), pointers: new Map(), audit: [], assets: new Map() };
  let chain: Promise<unknown> = Promise.resolve();
  const clone = (s: State): State => ({ drafts: new Map(s.drafts), revisions: new Map(s.revisions), artifacts: new Map(s.artifacts), pointers: new Map(s.pointers), audit: [...s.audit], assets: new Map(s.assets) });
  return {
    withTenant(tenantId, fn) {
      const run = chain.then(async () => {
        const work = clone(state);
        const rk = (r: number) => `${tenantId}/${r}`;
        const tx: TenantTx = {
          async saveDraft(d) { if (d.tenantId !== tenantId) throw new Error('tenant mismatch'); work.drafts.set(d.id, structuredClone(d)); },
          async getDraft(id) { const d = work.drafts.get(id); return d && d.tenantId === tenantId ? structuredClone(d) : undefined; },
          async nextRevision() { return Math.max(0, ...[...work.revisions.values()].filter((r) => r.tenantId === tenantId).map((r) => r.revision)) + 1; },
          async insertRevision(r, arts) {
            if (r.tenantId !== tenantId) throw new Error('tenant mismatch');
            if (work.revisions.has(rk(r.revision))) throw new ConflictError('revision exists');
            work.revisions.set(rk(r.revision), structuredClone(r));
            for (const a of arts) work.artifacts.set(`${rk(r.revision)}/${a.path}`, { ...a });
          },
          async getRevision(n) { const r = work.revisions.get(rk(n)); return r && structuredClone(r); },
          async listRevisions() { return [...work.revisions.values()].filter((r) => r.tenantId === tenantId).sort((a, b) => a.revision - b.revision).map((r) => ({ revision: r.revision, manifestHash: r.manifest.contentHash, createdBy: r.createdBy })); },
          async getArtifact(n, path) { const a = work.artifacts.get(`${rk(n)}/${path}`); return a && { ...a }; },
          async getPointer() { const p = work.pointers.get(tenantId); return p && { ...p }; },
          async setPointer(next, expected, _actor) {
            const cur = work.pointers.get(tenantId);
            if ((cur?.activeRevision ?? null) !== expected) throw new ConflictError(`expected ${expected}, active ${cur?.activeRevision ?? null}`);
            if (!work.revisions.has(rk(next))) throw new Error('unknown revision');
            const p = { tenantId, activeRevision: next, previousRevision: cur?.activeRevision ?? null };
            work.pointers.set(tenantId, p);
            return { ...p };
          },
          async audit(e) { if (e.tenantId !== tenantId) throw new Error('tenant mismatch'); work.audit.push(structuredClone(e)); },
          async listAudit() { return work.audit.filter((e) => e.tenantId === tenantId).map((e) => structuredClone(e)); },
          async putAsset(a) { const k = `${tenantId}/${a.assetId}`; if (!work.assets.has(k)) work.assets.set(k, structuredClone(a)); },
          async getAsset(id) { const a = work.assets.get(`${tenantId}/${id}`); return a && structuredClone(a); },
        };
        const result = await fn(tx);
        state = work; // commit
        return result;
      });
      chain = run.catch(() => undefined);
      return run;
    },
  };
}

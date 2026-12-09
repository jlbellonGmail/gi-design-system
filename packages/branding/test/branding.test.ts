// Branding service on both adapters (memory, Postgres/PGlite with RLS). Gate tags: [G07] isolation,
// [G04] contrast blocks publication, [G12] publication and rollback.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { loadCatalogFromRepo } from '@gi/theme-build';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADMIN_ROLE, BrandingError, applyMigrations, brandDocument, createBrandingService, memoryRepository, paletteFromSeed, postgresRepository, type Actor, type ThemeSpecV1 } from '@gi/branding';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const catalog = loadCatalogFromRepo(root);
const admin = (tenantId: string, userId = `admin@${tenantId}`): Actor => ({ userId, tenantId, roles: [ADMIN_ROLE] });
const viewer = (tenantId: string): Actor => ({ userId: `viewer@${tenantId}`, tenantId, roles: [] });
const spec = (tenantId: string, brand: Partial<ThemeSpecV1['brand']> = {}): ThemeSpecV1 => ({
  schemaVersion: 1, tenantId, revision: 1, baseTokenVersion: catalog.tokenVersion,
  brand: { seedSrgb: '#0d7a72', radiusPreset: 'rounded', fontPreset: 'gi', ...brand },
  defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' },
});
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof BrandingError ? e.code : `UNEXPECTED ${e}`));

async function pglite() {
  const db = new PGlite();
  await applyMigrations(db);
  return db;
}
const ADAPTERS = { memory: async () => memoryRepository(), postgres: async () => postgresRepository(await pglite()) };

test('seed palettes are deterministic, versioned and keep the seed hue', () => {
  const a = paletteFromSeed('#0d7a72');
  assert.deepEqual(a, paletteFromSeed('#0D7A72'));
  assert.equal(Object.keys(a).length, 11);
  const doc = brandDocument(spec('fixture-teal')) as any;
  assert.deepEqual(doc.$extensions['org.gi.design'], { layer: 'brand-ref', brand: 'fixture-teal', status: 'tenant', source: 'gi-seed-v1', seed: '#0d7a72' });
  assert.equal(doc.ref.shape.brand.control.$value, '{ref.radius.lg}');
});

for (const [name, make] of Object.entries(ADAPTERS)) {
  describe(`branding service (${name})`, () => {
    test(`[G12] draft → preview → publish → activate → rollback (${name})`, async () => {
      const svc = createBrandingService({ repository: await make(), catalog });
      const a = admin('fixture-teal');
      const { draftId } = await svc.saveDraft(a, spec('fixture-teal'));
      const preview = await svc.preview(a, 'fixture-teal', draftId);
      assert.equal(preview.ok, true, JSON.stringify(preview.errors));
      assert.equal(preview.manifest!.brandRevision, 1);
      assert.equal(await svc.active(viewer('fixture-teal'), 'fixture-teal'), undefined, 'preview does not publish');
      const r1 = await svc.publish(a, 'fixture-teal', draftId, null);
      assert.equal(r1.revision, 1);
      assert.equal(r1.manifest.contentHash, preview.manifest!.contentHash, 'published artifacts are the previewed ones');
      const { draftId: d2 } = await svc.saveDraft(a, spec('fixture-teal', { seedSrgb: '#2b4fd1', radiusPreset: 'subtle' }));
      const r2 = await svc.publish(a, 'fixture-teal', d2, 1);
      assert.equal(r2.revision, 2);
      assert.equal((await svc.active(viewer('fixture-teal'), 'fixture-teal'))!.revision, 2);
      // Artifacts are stored byte-exact and match the manifest digests.
      for (const art of Object.values(r2.manifest.artifacts)) {
        const stored = (await svc.artifact(viewer('fixture-teal'), 'fixture-teal', 2, art.path))!;
        assert.equal(createHash('sha256').update(stored.content).digest('hex'), art.sha256);
      }
      const rb = await svc.rollback(a, 'fixture-teal', 1, 2);
      assert.deepEqual(rb, { activeRevision: 1, previousRevision: 2 });
      const active = (await svc.active(viewer('fixture-teal'), 'fixture-teal'))!;
      assert.equal(active.manifest.contentHash, r1.manifest.contentHash, 'rollback re-activates the exact revision 1 artifacts');
      const h = await svc.history(a, 'fixture-teal');
      assert.deepEqual(h.revisions.map((r) => r.revision), [1, 2]);
      assert.deepEqual(h.audit.map((e) => e.action), ['draft.save', 'preview', 'publish', 'draft.save', 'publish', 'rollback']);
    });

    test(`[G12] concurrent publications with the same expected revision: exactly one wins (${name})`, async () => {
      const svc = createBrandingService({ repository: await make(), catalog });
      const a = admin('fixture-teal'), b = admin('fixture-teal', 'other-admin@fixture-teal');
      const [d1, d2] = await Promise.all([svc.saveDraft(a, spec('fixture-teal')), svc.saveDraft(b, spec('fixture-teal', { seedSrgb: '#6b46c1' }))]);
      const out = await Promise.all([code(svc.publish(a, 'fixture-teal', d1.draftId, null)), code(svc.publish(b, 'fixture-teal', d2.draftId, null))]);
      assert.deepEqual(out.sort(), ['REVISION_CONFLICT', 'ok']);
      assert.equal(await code(svc.rollback(a, 'fixture-teal', 1, 7)), 'REVISION_CONFLICT');
      assert.equal(await code(svc.rollback(a, 'fixture-teal', 9, 1)), 'NOT_FOUND');
    });

    test(`[G04][G12] a revision that fails contrast is not published; the active one is untouched (${name})`, async () => {
      const svc = createBrandingService({ repository: await make(), catalog });
      const a = admin('fixture-sun');
      const ok = await svc.saveDraft(a, spec('fixture-sun', { seedSrgb: '#0b62c4' }));
      await svc.publish(a, 'fixture-sun', ok.draftId, null);
      // A light yellow seed with white text on the primary action fails 4.5:1: no silent substitution.
      const bad = await svc.saveDraft(a, spec('fixture-sun', { seedSrgb: '#ffd54d', primaryOn: { light: { tone: '300', foreground: 'light' } } }));
      const preview = await svc.preview(a, 'fixture-sun', bad.draftId);
      assert.equal(preview.ok, false);
      assert.ok(preview.errors.some((e) => e.code === 'CONTRAST_FAILED'));
      const err = await svc.publish(a, 'fixture-sun', bad.draftId, 1).catch((e) => e);
      assert.equal(err.code, 'COMPILE_FAILED');
      assert.equal((await svc.active(viewer('fixture-sun'), 'fixture-sun'))!.revision, 1);
      const h = await svc.history(a, 'fixture-sun');
      assert.deepEqual(h.revisions.map((r) => r.revision), [1]);
      assert.equal(h.audit.at(-1)!.action, 'publish.rejected');
      // The same brand with a dark foreground on the yellow primary is publishable.
      const fixed = await svc.saveDraft(a, spec('fixture-sun', { seedSrgb: '#ffd54d', primaryOn: { light: { tone: '300', foreground: 'dark' } } }));
      const p = await svc.preview(a, 'fixture-sun', fixed.draftId);
      assert.ok(!p.errors.some((e) => e.detail?.startsWith('light/standard')), JSON.stringify(p.errors));
    });

    test(`[G07] tenant A cannot read, preview, publish or activate tenant B (${name})`, async () => {
      const svc = createBrandingService({ repository: await make(), catalog });
      const { draftId } = await svc.saveDraft(admin('fixture-teal'), spec('fixture-teal'));
      await svc.publish(admin('fixture-teal'), 'fixture-teal', draftId, null);
      const sun = admin('fixture-sun');
      assert.equal(await code(svc.saveDraft(sun, spec('fixture-teal'))), 'FORBIDDEN');
      assert.equal(await code(svc.preview(sun, 'fixture-teal', draftId)), 'FORBIDDEN');
      assert.equal(await code(svc.publish(sun, 'fixture-teal', draftId, 1)), 'FORBIDDEN');
      assert.equal(await code(svc.rollback(sun, 'fixture-teal', 1, 1)), 'FORBIDDEN');
      assert.equal(await code(svc.active(viewer('fixture-sun'), 'fixture-teal')), 'FORBIDDEN');
      assert.equal(await code(svc.artifact(viewer('fixture-sun'), 'fixture-teal', 1, 'x.css')), 'FORBIDDEN');
      // A draft id from another tenant is invisible even within the actor's own tenant.
      assert.equal(await code(svc.preview(sun, 'fixture-sun', draftId)), 'NOT_FOUND');
      assert.equal(await code(svc.publish(sun, 'fixture-sun', draftId, null)), 'NOT_FOUND');
      // Viewers cannot change branding.
      assert.equal(await code(svc.saveDraft(viewer('fixture-teal'), spec('fixture-teal'))), 'FORBIDDEN');
    });

    test(`invalid specs are rejected before anything is stored (${name})`, async () => {
      const svc = createBrandingService({ repository: await make(), catalog });
      const a = admin('fixture-teal');
      assert.equal(await code(svc.saveDraft(a, { ...spec('fixture-teal'), brand: { radiusPreset: 'subtle', fontPreset: 'gi' } })), 'INVALID_SPEC');
      assert.equal(await code(svc.saveDraft(a, { ...spec('fixture-teal'), extra: true })), 'INVALID_SPEC');
      assert.equal(await code(svc.saveDraft(a, { ...spec('fixture-teal'), baseTokenVersion: '9.9.9' })), 'VERSION_INCOMPATIBLE');
      // Logos are refused (no tenant asset storage yet) and the GI base tenant id is reserved.
      assert.equal(await code(svc.saveDraft(a, { ...spec('fixture-teal'), brand: { ...spec('fixture-teal').brand, logoLightAssetId: 'asset-1' } })), 'INVALID_SPEC');
      assert.equal(await code(svc.saveDraft(admin('gi'), spec('gi'))), 'INVALID_SPEC');
      assert.deepEqual((await svc.history(a, 'fixture-teal')).audit, []);
    });
  });
}

test('[G07] Postgres row level security isolates tenants even for direct SQL as the application role', async () => {
  const db = await pglite();
  const repo = postgresRepository(db);
  const svc = createBrandingService({ repository: repo, catalog });
  for (const t of ['fixture-teal', 'fixture-sun']) {
    const { draftId } = await svc.saveDraft(admin(t), spec(t));
    await svc.publish(admin(t), t, draftId, null);
  }
  const asTenant = (tenant: string, sql: string, params: unknown[] = []) => db.transaction(async (tx) => {
    await tx.query('select set_config($1, $2, true)', ['app.tenant_id', tenant]);
    await tx.query('set local role gi_branding_app');
    return tx.query<any>(sql, params);
  });
  const tenantsSeen = async (table: string) => (await asTenant('fixture-teal', `select distinct tenant_id from ${table} order by 1`)).rows.map((r) => r.tenant_id);
  for (const table of ['theme_draft', 'theme_revision', 'theme_artifact', 'tenant_theme_pointer', 'theme_audit']) assert.deepEqual(await tenantsSeen(table), ['fixture-teal'], table);
  // Writes into another tenant are refused by the policy WITH CHECK, or match zero rows.
  await assert.rejects(asTenant('fixture-teal', `insert into theme_audit (tenant_id, actor, action) values ('fixture-sun', 'x', 'preview')`), /row-level security/);
  const upd = await asTenant('fixture-teal', `update tenant_theme_pointer set updated_by = 'x' where tenant_id = 'fixture-sun'`);
  assert.equal(upd.affectedRows ?? 0, 0);
  // Without a tenant in the session nothing is visible.
  assert.deepEqual((await asTenant('', 'select count(*)::int as n from theme_revision')).rows, [{ n: 0 }]);
  // Published revisions and audit are immutable, even for their own tenant.
  await assert.rejects(asTenant('fixture-teal', `update theme_revision set created_by = 'x'`), /IMMUTABLE|permission denied/);
  await assert.rejects(asTenant('fixture-teal', 'delete from theme_audit'), /IMMUTABLE|permission denied/);
  // Migrations are idempotent.
  assert.deepEqual(await applyMigrations(db), []);
});

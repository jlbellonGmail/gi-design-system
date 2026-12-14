// Branding service on both adapters (memory, Postgres/PGlite with RLS). Gate tags: [G07] isolation,
// [G04] contrast blocks publication, [G12] publication and rollback.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { compileTheme, loadCatalogFromRepo } from '@gi/theme-build';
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
const enc = (s: string) => new TextEncoder().encode(s);
const SVG = (fill = '#0d7a72') => enc(`<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 32"><title>Logo ficticio</title><defs><linearGradient id="g"><stop offset="0" stop-color="${fill}"/></linearGradient></defs><rect width="32" height="32" rx="6" fill="url(#g)"/><text x="40" y="22">Ficticia</text></svg>`);
// 1×1 PNG (IHDR, IDAT, IEND).
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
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

    test(`[G04][G12] a revision written behind the service (direct SQL) is not served, activated or rolled back to (${name})`, async () => {
      const db = name === 'postgres' ? await pglite() : undefined;
      const repository = db ? postgresRepository(db) : memoryRepository();
      const withheld: string[] = [];
      const svc = createBrandingService({ repository, catalog, onUnverified: (t, r, why) => withheld.push(`${t}/${r}: ${why}`) });
      const T = `forge-${name}`, a = admin(T), v = viewer(T);
      const r1 = await svc.publish(a, T, (await svc.saveDraft(a, spec(T, { seedSrgb: '#0b62c4' }))).draftId, null);
      const files = async (n: number) => Object.fromEntries(await Promise.all(Object.values(r1.manifest.artifacts).map(async (x) => [x.path, (await svc.artifact(v, T, n, x.path))?.content])));
      // Rows written straight into the tables, as a holder of the API password with a real admin token can.
      const forge = (revision: number, specOf: ThemeSpecV1, manifest: typeof r1.manifest, content: Record<string, string>) => repository.withTenant(T, async (tx) => {
        await tx.insertRevision({ tenantId: T, revision, spec: specOf, manifest, createdBy: a.userId }, Object.values(manifest.artifacts).map((x) => ({ path: x.path, mediaType: x.mediaType, sha256: x.sha256, bytes: x.bytes, content: content[x.path]! })));
        await tx.setPointer(revision, (await tx.getPointer())!.activeRevision, a.userId);
      });
      const previewOf = async (brand: Partial<ThemeSpecV1['brand']>) => svc.preview(a, T, (await svc.saveDraft(a, spec(T, brand))).draftId);
      const reason = (n: number) => withheld.filter((w) => w.startsWith(`${T}/${n}: `)).join(' | ');
      const notServed = async (n: number, paths: string[]) => {
        assert.equal(await svc.active(v, T), undefined, `revision ${n}: not served as active`);
        for (const p of paths) assert.equal(await svc.artifact(v, T, n, p), undefined, `revision ${n}: ${p}`);
        assert.equal(await code(svc.rollback(a, T, n, n)), 'COMPILE_FAILED', `revision ${n}: no rollback to it`);
      };
      const restore = async (from: number) => assert.deepEqual(await svc.rollback(a, T, 1, from), { activeRevision: 1, previousRevision: from });
      // 1. The yellow brand that fails contrast, under the manifest and artifacts of a passing compilation.
      const p2 = await previewOf({ seedSrgb: '#0b62c4', radiusPreset: 'subtle' });
      await forge(2, { ...spec(T, { seedSrgb: '#ffd54d', primaryOn: { light: { tone: '300', foreground: 'light' } } } as Partial<ThemeSpecV1['brand']>), revision: 2 }, p2.manifest!, p2.files);
      await notServed(2, Object.keys(p2.files));
      assert.match(reason(2), /does not pass the gates: CONTRAST_FAILED/);
      await restore(2);
      // 2. Its own genuine manifest, one CSS file edited to a low-contrast colour (the row keeps the manifest digest).
      const p3 = await previewOf({ seedSrgb: '#0b62c4', fontPreset: 'gi', displayName: 'Sun' });
      const css = Object.values(p3.manifest!.artifacts).find((x) => x.path.startsWith('color.light.standard.'))!;
      const edited = p3.files[css.path]!.replace(/#[0-9a-f]{6}/i, '#ffff66');
      assert.notEqual(edited, p3.files[css.path]);
      await forge(3, { ...spec(T, { seedSrgb: '#0b62c4', fontPreset: 'gi', displayName: 'Sun' }), revision: 3 }, p3.manifest!, { ...p3.files, [css.path]: edited });
      await notServed(3, Object.keys(p3.files));
      assert.match(reason(3), new RegExp(`artifact ${css.path.replace(/\./g, '\\.')} differs`));
      await restore(3);
      // 3. Its own genuine artifacts under a manifest with one field changed.
      const p4 = await previewOf({ seedSrgb: '#2b4fd1' });
      await forge(4, { ...spec(T, { seedSrgb: '#2b4fd1' }), revision: 4 }, { ...p4.manifest!, engineRange: '>=0.0.0' }, p4.files);
      await notServed(4, Object.keys(p4.files));
      assert.match(reason(4), /stored manifest differs/);
      await restore(4);
      // 4. A coherent forgery: an active SVG logo inserted without the upload check, and a revision compiled offline
      //    from it (it passes contrast, its manifest and artifacts are exactly the compiler's).
      const evil = enc('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>');
      const evilId = createHash('sha256').update(evil).digest('hex');
      await repository.withTenant(T, (tx) => tx.putAsset({ assetId: evilId, mediaType: 'image/svg+xml', bytes: evil.length, content: evil, createdBy: a.userId }));
      const s5 = { ...spec(T, { seedSrgb: '#0b62c4', logoLightAssetId: evilId }), revision: 5 };
      const c5 = await compileTheme({ catalog, tenantId: T, revision: 5, brand: brandDocument(s5), status: 'tenant', defaults: s5.defaults, assets: { 'logo/light': { content: evil, mediaType: 'image/svg+xml', alt: `Logo de ${T}` } } });
      assert.equal(c5.ok, true, 'the offline compilation passes the gates');
      await forge(5, s5, c5.manifest!, Object.fromEntries(c5.files));
      await notServed(5, [...c5.files.keys()]);
      assert.equal(await svc.revisionAsset(v, T, 5, c5.manifest!.assets!['logo/light']!.path), undefined, 'the active logo is not served');
      assert.match(reason(5), /does not pass the asset check/);
      await restore(5);
      // The genuine revision is served again, byte for byte.
      assert.equal((await svc.active(v, T))!.manifest.contentHash, r1.manifest.contentHash);
      const f1 = await files(1);
      for (const x of Object.values(r1.manifest.artifacts)) assert.equal(createHash('sha256').update(f1[x.path]!).digest('hex'), x.sha256, x.path);
      // 5. A row added later to the verified revision, under a path its manifest does not declare (Postgres only).
      if (db) {
        const [first] = Object.values(r1.manifest.artifacts);
        await db.query('insert into theme_artifact (tenant_id, revision, path, media_type, sha256, bytes, content) values ($1, 1, $2, $3, $4, $5, $6)', [T, 'extra.css', 'text/css', first!.sha256, first!.bytes, f1[first!.path]]);
        assert.equal(await svc.artifact(v, T, 1, 'extra.css'), undefined, 'undeclared artifact path of a verified revision');
        assert.ok(await svc.artifact(v, T, 1, first!.path), 'the declared paths are still served');
      }
    });

    test(`[G12] a Storage failure while verifying withholds the revision for that request only (${name})`, async () => {
      const store = new Map<string, Uint8Array>();
      let failures = 0;
      const blobs = { async put(t: string, id: string, m: string, b: Uint8Array) { const p = `${t}/${id}.${m === 'image/png' ? 'png' : 'svg'}`; store.set(p, b); return p; }, async get(_t: string, p: string) { if (failures > 0) { failures--; return undefined; } return store.get(p); } };
      const svc = createBrandingService({ repository: await make(), catalog, blobs });
      const T = `storage-${name}`, a = admin(T), v = viewer(T);
      const up = await svc.uploadAsset(a, T, SVG(), 'image/svg+xml');
      const r = await svc.publish(a, T, (await svc.saveDraft(a, spec(T, { logoLightAssetId: up.assetId, displayName: `Storage ${name}` }))).draftId, null);
      failures = 1;
      assert.equal(await svc.active(v, T), undefined, 'Storage failed: withheld for this request');
      assert.equal((await svc.active(v, T))?.revision, r.revision, 'verified again on the next request');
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

    test(`[G07] tenant logos: only inert SVG or PNG, content-addressed, usable and readable only by their own tenant (${name})`, async () => {
      const svc = createBrandingService({ repository: await make(), catalog });
      const teal = admin('fixture-teal'), sun = admin('fixture-sun');
      const svg = SVG();
      const up = await svc.uploadAsset(teal, 'fixture-teal', svg, 'image/svg+xml');
      assert.equal(up.assetId, createHash('sha256').update(svg).digest('hex'));
      assert.deepEqual(await svc.uploadAsset(teal, 'fixture-teal', svg, 'image/svg+xml'), up, 'same bytes, same asset');
      const png = await svc.uploadAsset(teal, 'fixture-teal', PNG, 'image/png');
      assert.equal(png.mediaType, 'image/png');
      // Anything that could run, load or reference something else is refused, not cleaned.
      const bad: [Uint8Array, string, RegExp][] = [
        [enc('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml', /script/],
        [enc('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>'), 'image/svg+xml', /event handler/],
        [enc('<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.invalid/x.svg#a"/></svg>'), 'image/svg+xml', /internal references/],
        [enc('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><p>x</p></foreignObject></svg>'), 'image/svg+xml', /foreignObject/],
        [enc('<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'image/svg+xml', /root element|DOCTYPE/],
        [enc('<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://evil.invalid/p)"/></svg>'), 'image/svg+xml', /url\(#id\)/],
        [enc('<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>'), 'image/svg+xml', /<a>|not allowed/],
        [enc('<svg><rect/></svg>'), 'image/svg+xml', /namespace/],
        [enc('<html><body>x</body></html>'), 'image/svg+xml', /root element/],
        [Uint8Array.from([...PNG, 0, 1, 2]), 'image/png', /trailing data/],
        [enc('GIF89a'), 'image/gif', /media type/],
        [new Uint8Array(262_145), 'image/png', /size/],
      ];
      for (const [bytes, type, why] of bad) {
        const e = await svc.uploadAsset(teal, 'fixture-teal', bytes, type).then(() => undefined, (x) => x);
        assert.ok(e instanceof BrandingError && e.code === 'INVALID_ASSET', `${type} ${new TextDecoder().decode(bytes.slice(0, 60))}`);
        assert.match(e.message, why);
      }
      // Uploading requires the admin role of that very tenant.
      assert.equal(await code(svc.uploadAsset(viewer('fixture-teal'), 'fixture-teal', svg, 'image/svg+xml')), 'FORBIDDEN');
      assert.equal(await code(svc.uploadAsset(sun, 'fixture-teal', svg, 'image/svg+xml')), 'FORBIDDEN');
      // The logo travels in the manifest by hash, with integrity and alternative text; it changes contentHash.
      const plain = await svc.publish(teal, 'fixture-teal', (await svc.saveDraft(teal, spec('fixture-teal'))).draftId, null);
      const withLogo = await svc.publish(teal, 'fixture-teal', (await svc.saveDraft(teal, spec('fixture-teal', { displayName: 'Fixture Teal', logoLightAssetId: up.assetId, logoDarkAssetId: png.assetId }))).draftId, 1);
      const logo = withLogo.manifest.assets?.['logo/light'];
      assert.ok(logo && logo.sha256 === up.assetId && logo.mediaType === 'image/svg+xml' && logo.bytes === svg.length && logo.alt === 'Logo de Fixture Teal');
      assert.match(logo.path, /^logo-light\.[0-9a-f]{12}\.svg$/);
      assert.match(logo.integrity, /^sha384-/);
      assert.equal(withLogo.manifest.assets?.['logo/dark']?.mediaType, 'image/png');
      assert.equal(plain.manifest.assets, undefined);
      assert.notEqual(withLogo.manifest.contentHash, plain.manifest.contentHash);
      const served = await svc.revisionAsset(viewer('fixture-teal'), 'fixture-teal', withLogo.revision, logo.path);
      assert.deepEqual(served && Buffer.from(served.content), Buffer.from(svg));
      assert.equal(await svc.revisionAsset(viewer('fixture-teal'), 'fixture-teal', withLogo.revision, 'logo-light.000000000000.svg'), undefined);
      // Another tenant can neither reference the asset in its spec nor read it, even knowing its hash.
      assert.equal(await code(svc.saveDraft(sun, spec('fixture-sun', { logoLightAssetId: up.assetId }))), 'INVALID_SPEC');
      assert.equal(await code(svc.revisionAsset(viewer('fixture-sun'), 'fixture-teal', withLogo.revision, logo.path)), 'FORBIDDEN');
      assert.equal(await svc.draftAsset(sun, 'fixture-sun', up.assetId), undefined);
      assert.equal(await code(svc.draftAsset(viewer('fixture-teal'), 'fixture-teal', up.assetId)), 'FORBIDDEN');
      assert.equal((await svc.history(teal, 'fixture-teal')).audit.filter((e) => e.action === 'asset.upload').length, 3);
    });

    test(`invalid specs are rejected before anything is stored (${name})`, async () => {
      const svc = createBrandingService({ repository: await make(), catalog });
      const a = admin('fixture-teal');
      assert.equal(await code(svc.saveDraft(a, { ...spec('fixture-teal'), brand: { radiusPreset: 'subtle', fontPreset: 'gi' } })), 'INVALID_SPEC');
      assert.equal(await code(svc.saveDraft(a, { ...spec('fixture-teal'), extra: true })), 'INVALID_SPEC');
      assert.equal(await code(svc.saveDraft(a, { ...spec('fixture-teal'), baseTokenVersion: '9.9.9' })), 'VERSION_INCOMPATIBLE');
      // A logo id that is not an asset of the tenant is refused, and the GI base tenant id is reserved.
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
    const { assetId } = await svc.uploadAsset(admin(t), t, SVG(), 'image/svg+xml');
    const { draftId } = await svc.saveDraft(admin(t), spec(t, { logoLightAssetId: assetId }));
    await svc.publish(admin(t), t, draftId, null);
  }
  const asTenant = (tenant: string, sql: string, params: unknown[] = []) => db.transaction(async (tx) => {
    await tx.query('select set_config($1, $2, true)', ['app.tenant_id', tenant]);
    await tx.query('set local role gi_branding_app');
    return tx.query<any>(sql, params);
  });
  const tenantsSeen = async (table: string) => (await asTenant('fixture-teal', `select distinct tenant_id from ${table} order by 1`)).rows.map((r) => r.tenant_id);
  for (const table of ['theme_draft', 'theme_revision', 'theme_artifact', 'tenant_theme_pointer', 'theme_audit', 'theme_asset']) assert.deepEqual(await tenantsSeen(table), ['fixture-teal'], table);
  // Writes into another tenant are refused by the policy WITH CHECK, or match zero rows.
  await assert.rejects(asTenant('fixture-teal', `insert into theme_audit (tenant_id, actor, action) values ('fixture-sun', 'x', 'preview')`), /row-level security/);
  const upd = await asTenant('fixture-teal', `update tenant_theme_pointer set updated_by = 'x' where tenant_id = 'fixture-sun'`);
  assert.equal(upd.affectedRows ?? 0, 0);
  // Without a tenant in the session nothing is visible.
  assert.deepEqual((await asTenant('', 'select count(*)::int as n from theme_revision')).rows, [{ n: 0 }]);
  // Published revisions and audit are immutable, even for their own tenant.
  await assert.rejects(asTenant('fixture-teal', `update theme_revision set created_by = 'x'`), /IMMUTABLE|permission denied/);
  await assert.rejects(asTenant('fixture-teal', 'delete from theme_audit'), /IMMUTABLE|permission denied/);
  await assert.rejects(asTenant('fixture-teal', `insert into theme_asset (tenant_id, asset_id, media_type, bytes, content, created_by) values ('fixture-sun', repeat('a', 64), 'image/png', 1, '\\x00', 'x')`), /row-level security/);
  await assert.rejects(asTenant('fixture-teal', `update theme_asset set created_by = 'x'`), /IMMUTABLE|permission denied/);
  // Migrations are idempotent.
  assert.deepEqual(await applyMigrations(db), []);
});

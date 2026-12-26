// A logo row's storage_path must name its own object (<tenant>/<asset>.<ext>): the service refuses a row that points
// elsewhere even if the blob store would serve it, and the Supabase variant's database constraint rejects it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalogFromRepo } from '@gi/theme-build';
import { ADMIN_ROLE, BrandingError, applyMigrations, createBrandingService, postgresRepository, type Actor, type ThemeSpecV1 } from '@gi/branding';

const catalog = loadCatalogFromRepo(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
const admin = (tenantId: string): Actor => ({ userId: `admin@${tenantId}`, tenantId, roles: [ADMIN_ROLE] });
const spec = (tenantId: string, assetId: string): ThemeSpecV1 => ({
  schemaVersion: 1, tenantId, revision: 1, baseTokenVersion: catalog.tokenVersion,
  brand: { seedSrgb: '#0d7a72', radiusPreset: 'rounded', fontPreset: 'gi', logoLightAssetId: assetId },
  defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' },
});
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Logo ficticio de B</title><rect width="10" height="10"/></svg>');

/** A permissive store: it serves any path to anyone (the worst case: Storage policies not in the way). */
const store = () => {
  const m = new Map<string, Uint8Array>();
  return { m, blobs: { async put(t: string, id: string, mt: string, b: Uint8Array) { const p = `${t}/${id}.${mt === 'image/png' ? 'png' : 'svg'}`; m.set(p, b); return p; }, async get(_t: string, p: string) { return m.get(p); } } };
};

test('[G07] a logo row pointing at another tenant\'s object is refused by the service, even when the store serves it', async () => {
  const db = new PGlite();
  await applyMigrations(db);
  const { blobs } = store();
  const svc = createBrandingService({ repository: postgresRepository(db), catalog, blobs });
  const b = await svc.uploadAsset(admin('fixture-sun'), 'fixture-sun', SVG, 'image/svg+xml');
  // Direct SQL (owner, outside the service): tenant A gets a row whose asset id is B's hash and whose path is B's object.
  await db.query(`insert into theme_asset (tenant_id, asset_id, media_type, bytes, storage_path, created_by) values ('fixture-teal', $1, 'image/svg+xml', $2, $3, 'x')`, [b.assetId, b.bytes, `fixture-sun/${b.assetId}.svg`]);
  await assert.rejects((async () => { const { draftId } = await svc.saveDraft(admin('fixture-teal'), spec('fixture-teal', b.assetId)); await svc.publish(admin('fixture-teal'), 'fixture-teal', draftId, null); })(), (e: unknown) => e instanceof BrandingError && e.code === 'INVALID_ASSET' && /not its own/.test(e.message));
  // B's own logo is still served to B.
  const { draftId: d2 } = await svc.saveDraft(admin('fixture-sun'), spec('fixture-sun', b.assetId));
  await svc.publish(admin('fixture-sun'), 'fixture-sun', d2, null);
});

test('the Supabase variant bounds storage_path to the row in the database too (migrations/supabase/003)', async () => {
  const db = new PGlite();
  await applyMigrations(db);
  const insert = (tenant: string, path: string, id = 'a') => db.query(`insert into theme_asset (tenant_id, asset_id, media_type, bytes, storage_path, created_by) values ($1, $2, 'image/png', 10, $3, 'x')`, [tenant, id.repeat(64), path]).then(() => 'ok', (e: Error) => e.message);
  // Without the constraint the base schema accepts any well-formed path, another tenant's included.
  assert.equal(await insert('fixture-teal', `fixture-sun/${'a'.repeat(64)}.png`), 'ok');
  // A database already holding such a row cannot take the constraint: the migration fails loudly instead of ignoring it.
  const sql = readFileSync(new URL('../migrations/supabase/003_asset_path_bound.sql', import.meta.url), 'utf8');
  await assert.rejects(db.exec(sql), /violated by some row/);
  const fresh = new PGlite();
  await applyMigrations(fresh);
  await fresh.exec(sql);
  const insert2 = (tenant: string, path: string, id: string) => fresh.query(`insert into theme_asset (tenant_id, asset_id, media_type, bytes, storage_path, created_by) values ($1, $2, 'image/png', 10, $3, 'x')`, [tenant, id.repeat(64), path]).then(() => 'ok', (e: Error) => e.message);
  assert.match(String(await insert2('fixture-teal', `fixture-sun/${'c'.repeat(64)}.png`, 'c')), /theme_asset_storage_path_bound/, 'another tenant');
  assert.match(String(await insert2('fixture-teal', `fixture-teal/${'b'.repeat(64)}.png`, 'd')), /theme_asset_storage_path_bound/, 'another asset');
  assert.match(String(await insert2('fixture-teal', `fixture-teal/${'e'.repeat(64)}.svg`, 'e')), /theme_asset_storage_path_bound/, 'wrong extension');
  assert.equal(await insert2('fixture-teal', `fixture-teal/${'f'.repeat(64)}.png`, 'f'), 'ok', 'its own object');
});

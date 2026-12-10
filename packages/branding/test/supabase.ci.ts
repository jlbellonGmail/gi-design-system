// Branding on a real Supabase stack: Auth (GoTrue) sessions, Postgres row level security bound to the user's
// tenant memberships, and Storage policies for tenant logos. All users and tenants are fictitious.
// Needs the local stack (`npx supabase start`); it prepares it with scripts/supabase/seed.mjs. Outside the
// *.test.ts glob on purpose: runs in CI job "supabase" and locally on demand:
//   node --conditions=gi-source --test packages/branding/test/supabase.ci.ts
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalogFromRepo } from '@gi/theme-build';
import { ADMIN_ROLE, BrandingError, createBrandingService, postgresRepository, supabaseClaims, supabaseMemberships, supabasePgClient, supabaseSignIn, supabaseStorageBlobs, supabaseUser, type Actor, type SupabaseUser } from '@gi/branding';
// @ts-expect-error plain ESM script without types
import { seed } from '../../../scripts/supabase/seed.mjs';
// @ts-expect-error plain ESM script without types
import { supabaseStatus } from '../../../scripts/supabase/status.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const catalog = loadCatalogFromRepo(root);
const enc = (s: string) => new TextEncoder().encode(s);
const svg = (label: string) => enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 16"><title>${label}</title><rect width="16" height="16" fill="#0d7a72"/></svg>`);
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof BrandingError ? e.code : `UNEXPECTED ${e}`));

let s: { url: string; dbUrl: string; publishableKey: string };
let pool: pg.Pool;
let users: { email: string; tenantId: string; role: string; password: string }[];
const cfg = () => ({ url: s.url, publishableKey: s.publishableKey });

before(async () => {
  s = supabaseStatus();
  ({ users } = await seed());
  pool = new pg.Pool({ connectionString: s.dbUrl, max: 4 });
});
after(async () => { await pool?.end(); });

/** A real session: sign in with Auth, verify the token with Auth, read memberships under RLS. */
async function login(email: string) {
  const u = users.find((x) => x.email === email)!;
  const session = await supabaseSignIn(cfg(), email, u.password);
  assert.ok(session, `sign-in ${email}`);
  const user = (await supabaseUser(cfg(), session.accessToken))!;
  const db = supabasePgClient(pool);
  const memberships = await supabaseMemberships(db, user);
  /** Service as this user; a test can still hand it a forged actor, so that only the database can refuse. */
  const service = () => createBrandingService({ repository: postgresRepository(db, { role: 'authenticated', jwtClaims: supabaseClaims(user) }), catalog, blobs: supabaseStorageBlobs(cfg(), session.accessToken) });
  const actor = (tenantId: string, roles?: string[]): Actor => ({ userId: user.email ?? user.id, tenantId, roles: roles ?? (memberships.find((m) => m.tenantId === tenantId)?.role === ADMIN_ROLE ? [ADMIN_ROLE] : []) });
  return { user, token: session.accessToken, memberships, service, actor };
}

test('[G07] Supabase Auth: real password sessions, verified by Auth; bad passwords and forged tokens get nothing', async () => {
  assert.equal(await supabaseSignIn(cfg(), 'admin.teal@fixture-teal.example', 'not-the-password-123'), undefined);
  assert.equal(await supabaseUser(cfg(), 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged'), undefined);
  const teal = await login('admin.teal@fixture-teal.example');
  assert.match(teal.user.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(teal.memberships, [{ tenantId: 'fixture-teal', role: 'branding-admin' }]);
  assert.deepEqual((await login('viewer.teal@fixture-teal.example')).memberships, [{ tenantId: 'fixture-teal', role: 'viewer' }]);
  assert.deepEqual((await login('admin.sun@fixture-sun.example')).memberships, [{ tenantId: 'fixture-sun', role: 'branding-admin' }]);
});

test('[G07] Supabase row level security: membership decides, even when the service is bypassed', async () => {
  const teal = await login('admin.teal@fixture-teal.example');
  const viewer = await login('viewer.teal@fixture-teal.example');
  const sun = await login('admin.sun@fixture-sun.example');
  const svc = teal.service();
  const before = (await svc.history(teal.actor('fixture-teal'), 'fixture-teal')).pointer?.activeRevision ?? null;
  const { draftId } = await svc.saveDraft(teal.actor('fixture-teal'), { schemaVersion: 1, tenantId: 'fixture-teal', revision: 1, baseTokenVersion: catalog.tokenVersion, brand: { seedSrgb: '#0d7a72', radiusPreset: 'rounded', fontPreset: 'gi' }, defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' } });
  const pub = await svc.publish(teal.actor('fixture-teal'), 'fixture-teal', draftId, before);
  assert.equal((await viewer.service().active(viewer.actor('fixture-teal'), 'fixture-teal'))?.revision, pub.revision);
  // A viewer that the service is told is an admin: the database refuses the write (membership is viewer).
  const forgedAdmin = viewer.actor('fixture-teal', [ADMIN_ROLE]);
  await assert.rejects(viewer.service().saveDraft(forgedAdmin, { schemaVersion: 1, tenantId: 'fixture-teal', revision: 1, baseTokenVersion: catalog.tokenVersion, brand: { seedSrgb: '#6b46c1', radiusPreset: 'subtle', fontPreset: 'gi' }, defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' } }), /row-level security/);
  // Another tenant's admin, told by a forged actor that it belongs to fixture-teal: the database shows nothing.
  const forgedTenant = sun.actor('fixture-teal', [ADMIN_ROLE]);
  assert.equal(await sun.service().active(forgedTenant, 'fixture-teal'), undefined);
  assert.equal(await code(sun.service().publish(forgedTenant, 'fixture-teal', draftId, pub.revision)), 'NOT_FOUND');
  assert.deepEqual((await sun.service().history(forgedTenant, 'fixture-teal')).revisions, []);
  // Anonymous REST (publishable key only, PostgREST) reads nothing of the branding schema.
  for (const table of ['theme_revision', 'theme_artifact', 'gi_tenant_member', 'gi_schema_migrations', 'theme_asset']) {
    const r = await fetch(`${s.url}/rest/v1/${table}?select=*`, { headers: { apikey: s.publishableKey } });
    const body = r.ok ? await r.json() : [];
    assert.ok(!r.ok || (Array.isArray(body) && body.length === 0), `${table} via anon REST: ${r.status}`);
  }
  // The same as an authenticated user of fixture-teal through REST: no app.tenant_id in the session, no rows.
  const rest = await fetch(`${s.url}/rest/v1/theme_revision?select=tenant_id`, { headers: { apikey: s.publishableKey, authorization: `Bearer ${teal.token}` } });
  assert.deepEqual(rest.ok ? await rest.json() : [], []);
});

test('[G07] Supabase Storage: tenant logos in a private bucket, readable and writable only through memberships', async () => {
  const teal = await login('admin.teal@fixture-teal.example');
  const viewer = await login('viewer.teal@fixture-teal.example');
  const sun = await login('admin.sun@fixture-sun.example');
  const logo = svg(`Logo ficticio ${Date.now()}`);
  const up = await teal.service().uploadAsset(teal.actor('fixture-teal'), 'fixture-teal', logo, 'image/svg+xml');
  const path = `fixture-teal/${up.assetId}.svg`;
  // The object exists in Storage, private: its own tenant's viewer reads it, another tenant cannot.
  assert.deepEqual(Buffer.from((await supabaseStorageBlobs(cfg(), viewer.token).get('fixture-teal', path))!), Buffer.from(logo));
  assert.equal(await supabaseStorageBlobs(cfg(), sun.token).get('fixture-teal', path), undefined);
  const anon = await fetch(`${s.url}/storage/v1/object/public/gi-tenant-assets/${path}`);
  assert.ok(!anon.ok, `public URL must not serve a private logo (${anon.status})`);
  // Writing into another tenant's folder, or as a viewer, is refused by Storage itself.
  await assert.rejects(supabaseStorageBlobs(cfg(), sun.token).put('fixture-teal', 'a'.repeat(64), 'image/svg+xml', logo), /Storage upload (400|403)/);
  await assert.rejects(supabaseStorageBlobs(cfg(), viewer.token).put('fixture-teal', 'b'.repeat(64), 'image/svg+xml', logo), /Storage upload (400|403)/);
  // Published with the logo: the manifest carries its hash, the viewer gets the bytes back through the service.
  const svc = teal.service();
  const active = (await svc.history(teal.actor('fixture-teal'), 'fixture-teal')).pointer?.activeRevision ?? null;
  const { draftId } = await svc.saveDraft(teal.actor('fixture-teal'), { schemaVersion: 1, tenantId: 'fixture-teal', revision: 1, baseTokenVersion: catalog.tokenVersion, brand: { displayName: 'Fixture Teal', seedSrgb: '#0d7a72', radiusPreset: 'rounded', fontPreset: 'gi', logoLightAssetId: up.assetId }, defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' } });
  const pub = await svc.publish(teal.actor('fixture-teal'), 'fixture-teal', draftId, active);
  const entry = pub.manifest.assets!['logo/light']!;
  assert.equal(entry.sha256, up.assetId);
  const served = await viewer.service().revisionAsset(viewer.actor('fixture-teal'), 'fixture-teal', pub.revision, entry.path);
  assert.deepEqual(served && Buffer.from(served.content), Buffer.from(logo));
  // fixture-sun can neither use the asset in its own spec nor read it.
  assert.equal(await code(sun.service().saveDraft(sun.actor('fixture-sun'), { schemaVersion: 1, tenantId: 'fixture-sun', revision: 1, baseTokenVersion: catalog.tokenVersion, brand: { seedSrgb: '#cc9200', radiusPreset: 'rounded', fontPreset: 'gi', logoLightAssetId: up.assetId }, defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' } })), 'INVALID_SPEC');
  assert.equal(await code(sun.service().revisionAsset(sun.actor('fixture-sun'), 'fixture-teal', pub.revision, entry.path)), 'FORBIDDEN');
});

export type { SupabaseUser };

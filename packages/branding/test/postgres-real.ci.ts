// Branding on a real PostgreSQL server with several connections (READ COMMITTED), where transactions actually run
// concurrently — PGlite serializes them. Runs when GI_PG_URL points to a disposable database (CI: Postgres 16 service).
// Outside the *.test.ts glob on purpose: it runs only in the CI job "postgres" (and locally with GI_PG_URL set).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalogFromRepo } from '@gi/theme-build';
import { ADMIN_ROLE, BrandingError, applyMigrations, createBrandingService, postgresRepository, type SqlClient, type SqlTx } from '@gi/branding';

const url = process.env.GI_PG_URL;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function poolClient(pool: pg.Pool): SqlClient & { exec(sql: string): Promise<unknown> } {
  const wrap = (c: { query: pg.Pool['query'] }): SqlTx => ({ query: async (sql, params) => { const r = await c.query(sql, params as unknown[]); return { rows: r.rows, affectedRows: r.rowCount ?? 0 }; } });
  return {
    ...wrap(pool),
    exec: (sql) => pool.query(sql),
    async transaction(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn(wrap(c as unknown as { query: pg.Pool['query'] }));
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

test('[PG-REAL] concurrent publications on separate connections: exactly one wins, revisions stay contiguous, RLS holds', { skip: !url && !process.env.CI && 'GI_PG_URL not set (runs in CI against a Postgres 16 service)' }, async () => {
  assert.ok(url, 'GI_PG_URL is required in CI: a skipped real-Postgres test must not turn the job green');
  const pool = new pg.Pool({ connectionString: url, max: 8 });
  try {
    const db = poolClient(pool);
    await applyMigrations(db);
    const svc = createBrandingService({ repository: postgresRepository(db), catalog: loadCatalogFromRepo(root) });
    const tenant = `fixture-pg-${Date.now().toString(36)}`;
    const admin = { userId: `admin@${tenant}`, tenantId: tenant, roles: [ADMIN_ROLE] };
    const spec = (seed: string) => ({ schemaVersion: 1, tenantId: tenant, revision: 1, baseTokenVersion: '0.1.0', brand: { seedSrgb: seed, radiusPreset: 'rounded', fontPreset: 'gi' }, defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' } });
    // Seeds checked to pass every gate (#2f855a, for one, fails contrast deterministically and would be COMPILE_FAILED).
    const seeds = ['#0d7a72', '#2b4fd1', '#6b46c1', '#0b62c4', '#1f6f43', '#c05621'];
    const outcome = (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof BrandingError ? e.code : `UNEXPECTED ${e}`));

    // First activation raced by six connections (insert of the pointer row and of revision 1).
    const first = await Promise.all(seeds.map(async (s) => outcome(svc.publish(admin, tenant, (await svc.saveDraft(admin, spec(s))).draftId, null))));
    assert.equal(first.filter((x) => x === 'ok').length, 1, JSON.stringify(first));
    assert.ok(first.every((x) => x === 'ok' || x === 'REVISION_CONFLICT'), JSON.stringify(first));
    // Next revision raced with the same expected active revision.
    const second = await Promise.all(seeds.map(async (s) => outcome(svc.publish(admin, tenant, (await svc.saveDraft(admin, spec(s))).draftId, 1))));
    assert.equal(second.filter((x) => x === 'ok').length, 1, JSON.stringify(second));
    assert.ok(second.every((x) => x === 'ok' || x === 'REVISION_CONFLICT'), JSON.stringify(second));
    const h = await svc.history(admin, tenant);
    assert.deepEqual(h.revisions.map((r) => r.revision), [1, 2]);
    assert.equal(h.pointer?.activeRevision, 2);

    // RLS on a real server: another tenant's session sees none of these rows.
    const seen = await db.transaction(async (q) => {
      await q.query('select set_config($1, $2, true)', ['app.tenant_id', `${tenant}-other`]);
      await q.query('set local role gi_branding_app');
      return (await q.query<{ n: number }>('select count(*)::int as n from theme_revision where tenant_id = $1', [tenant])).rows[0]!.n;
    });
    assert.equal(seen, 0);
  } finally {
    await pool.end();
  }
});

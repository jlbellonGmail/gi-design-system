#!/usr/bin/env node
// Reverses scripts/gi-core/deploy.mjs and scripts/gi-core/test-tenants.mjs on a target.
//   node scripts/gi-core/undeploy.mjs --target <t> --test-data   only the two test tenants and their fictitious users
//   node scripts/gi-core/undeploy.mjs --target <t> --all         test data, logos, bucket, storage policies, schema
//                                                                gi_branding, API role and the branding:manage permission
// Without one of those flags it only prints what it would remove. It never touches other tenants or users: it
// deletes the two fixed test tenant ids and Auth users of the fictitious test domain only. Published revisions are
// immutable by design, so removing a tenant's brand history means removing the whole schema (--all).
import { resolve } from 'node:path';
import { API_ROLE, BUCKET, CORE_READER_ROLE, RUNTIME_ROLE, SCHEMA, adminRunner, parseTarget } from './target.mjs';
import { TEST_EMAIL, TEST_TENANTS, authAdmin } from './test-tenants.mjs';

const ids = Object.values(TEST_TENANTS).map((t) => `'${t.id}'`).join(', ');

async function storage(keys) {
  // New secret keys (sb_secret_…) go in apikey only: the hosted gateway rejects them as a Bearer token.
  const headers = { apikey: keys.secretKey, 'content-type': 'application/json' };
  const call = async (path, init = {}) => { const r = await fetch(`${keys.url}/storage/v1${path}`, { ...init, headers }); return { status: r.status, body: r.ok ? await r.json().catch(() => ({})) : undefined }; };
  return {
    /** Every object of the bucket, folder by folder (one folder per tenant), page by page. */
    async objects() {
      const list = async (prefix) => {
        const out = [];
        for (let offset = 0; ; offset += 1000) {
          const r = await call(`/object/list/${BUCKET}`, { method: 'POST', body: JSON.stringify({ prefix, limit: 1000, offset }) });
          if (r.status !== 200) throw Object.assign(new Error(`Storage list ${BUCKET}/${prefix}: HTTP ${r.status}`), { status: r.status });
          out.push(...r.body);
          if (r.body.length < 1000) return out;
        }
      };
      let top;
      try { top = await list(''); } catch (e) { if (e.status === 400 || e.status === 404) return []; throw e; }
      const out = [];
      for (const f of top) for (const o of await list(`${f.name}/`)) out.push(`${f.name}/${o.name}`);
      return out;
    },
    async remove(paths) {
      for (let i = 0; i < paths.length; i += 500) {
        const r = await call(`/object/${BUCKET}`, { method: 'DELETE', body: JSON.stringify({ prefixes: paths.slice(i, i + 500) }) });
        if (r.status !== 200) throw new Error(`Storage delete in ${BUCKET}: HTTP ${r.status}`);
      }
    },
    async dropBucket() {
      const r = await call(`/bucket/${BUCKET}`, { method: 'DELETE' });
      if (r.status !== 200 && r.status !== 404) throw new Error(`Storage drop bucket ${BUCKET}: HTTP ${r.status}`);
    },
  };
}

export async function undeploy(target, { testData, all }) {
  const db = await adminRunner(target);
  const report = [];
  try {
    const auth = await authAdmin(db.keys);
    const testUsers = (await auth.list()).filter((u) => TEST_EMAIL.test(u.email ?? ''));
    report.push(`tenants de prueba: ${Object.values(TEST_TENANTS).map((t) => t.name).join(' y ')}`, `usuarios ficticios: ${testUsers.map((u) => u.email).join(', ') || 'ninguno'}`);
    const st = await storage(db.keys);
    const objects = all ? await st.objects() : [];
    // branding:manage is removed only if no role outside the test tenants uses it (it may predate this module).
    const [{ j: foreign }] = all ? await db.sql(`select count(*) as j from core.roles where permission_codes ? 'branding:manage' and tenant_id not in (${ids})`) : [{ j: 0 }];
    const keepPermission = Number(foreign) > 0;
    if (all) report.push(`logos en ${BUCKET}: ${objects.length}`, `esquemas ${SCHEMA} y gi_branding_private (con la extensión http), roles ${API_ROLE}, ${RUNTIME_ROLE} y ${CORE_READER_ROLE}, y políticas de storage`, keepPermission ? `permiso branding:manage: se conserva (${foreign} rol(es) fuera de los tenants de prueba lo usan)` : 'permiso branding:manage');
    if (!testData && !all) return { dryRun: true, report };
    await db.sql(`begin;
delete from core.tenants where id in (${ids});
delete from core.user_profiles where external_subject in (${testUsers.map((u) => `'${u.id}'`).join(', ') || "''"});
commit;`, { write: true });
    for (const u of testUsers) await auth.remove(u.id);
    if (all) {
      if (objects.length) await st.remove(objects);
      await st.dropBucket();
      await db.sql(`begin;
drop policy if exists gi_branding_assets_read on storage.objects;
drop policy if exists gi_branding_assets_insert on storage.objects;
drop schema if exists ${SCHEMA} cascade;
-- gi-core/008: the private schema holds the http extension (only there, and only for branding), its endpoint and cache.
drop schema if exists gi_branding_private cascade;
${keepPermission ? '' : "delete from core.permissions where code = 'branding:manage';"}
commit;
do $$ begin
  if exists (select 1 from pg_roles where rolname = '${API_ROLE}') then drop role ${API_ROLE}; end if;
  if exists (select 1 from pg_roles where rolname = '${RUNTIME_ROLE}') then drop role ${RUNTIME_ROLE}; end if;
  if exists (select 1 from pg_roles where rolname = '${CORE_READER_ROLE}') then drop role ${CORE_READER_ROLE}; end if;
end $$;${target === 'gi-dev' ? `
-- Created by the base migration; on gi-dev nothing else uses it (locally the public variant does, so it stays).
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'gi_branding_app') then drop role gi_branding_app; end if;
end $$;` : ''}`, { write: true });
    }
    return { dryRun: false, report };
  } finally { await db.end(); }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const target = parseTarget(process.argv);
  const r = await undeploy(target, { testData: process.argv.includes('--test-data'), all: process.argv.includes('--all') });
  console.log(`${target}: ${r.dryRun ? 'SIMULACIÓN (agregar --test-data o --all para ejecutar)' : 'eliminado'}`);
  for (const l of r.report) console.log(`  ${l}`);
}

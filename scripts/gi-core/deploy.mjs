#!/usr/bin/env node
// Deploys the GI core variant of branding: schema gi_branding with the base migrations, the core membership
// policies, the private logo bucket and the restricted API role. Idempotent (records applied files in
// gi_branding.gi_schema_migrations); each file runs in its own transaction.
//   node scripts/gi-core/deploy.mjs --target local     disposable replica on the local Supabase stack (core replica first)
//   node scripts/gi-core/deploy.mjs --target gi-dev    the gi-dev project, through the operator's Supabase CLI session
//   add --plan to print what would be applied without changing anything
// Reverse: node scripts/gi-core/undeploy.mjs --target <t>.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { GI_CORE_MIGRATIONS_DIR, MIGRATIONS_DIR } from '@gi/branding';
import { root } from '../supabase/status.mjs';
import { API_ROLE, SCHEMA, adminRunner, apiPool, parseTarget, secretFile, writeSecret } from './target.mjs';

const files = (dir, prefix) => readdirSync(dir).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort().map((f) => ({ name: prefix + f, sql: readFileSync(join(dir, f), 'utf8') }));
export const MIGRATIONS = [...files(MIGRATIONS_DIR, ''), ...files(GI_CORE_MIGRATIONS_DIR, 'gi-core/')];
const q = (s) => `'${s.replace(/'/g, "''")}'`;

/** PostgreSQL SCRAM-SHA-256 verifier (RFC 5802 / RFC 7677), the form ALTER ROLE ... PASSWORD stores as is. */
export function scramVerifier(password, salt = randomBytes(16), iterations = 4096) {
  const salted = pbkdf2Sync(password.normalize('NFKC'), salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const serverKey = createHmac('sha256', salted).update('Server Key').digest();
  return ['SCRAM-SHA-256', '$', `${iterations}:${salt.toString('base64')}`, '$', `${storedKey.toString('base64')}:${serverKey.toString('base64')}`].join('');
}

/** project_id of the local stack (supabase/config.jsonc): its containers are named supabase_<service>_<project_id>. */
function localProjectId() {
  const m = /"project_id"\s*:\s*"([a-z0-9_-]+)"/.exec(readFileSync(join(root, 'supabase/config.jsonc'), 'utf8'));
  if (!m) throw new Error('supabase/config.jsonc: project_id not found');
  return m[1];
}

export async function deploy(target, { plan = false } = {}) {
  const db = await adminRunner(target);
  try {
    // The local replica of core is part of the deployment, so a plan does not create it.
    if (target === 'local' && !plan) await db.sql(readFileSync(join(root, 'packages/branding/test/fixtures/gi-core-replica.sql'), 'utf8'), { write: true });
    const [{ j: state }] = await db.sql(`select json_build_object(
      'core', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'core' and c.relname in ('tenants','user_profiles','memberships','roles','membership_roles','permissions')),
      'recorded', to_regclass('${SCHEMA}.gi_schema_migrations') is not null) as j`);
    state.applied = state.recorded ? (await db.sql(`select coalesce(json_agg(name order by name), '[]'::json) as j from ${SCHEMA}.gi_schema_migrations`))[0].j : [];
    if (Number(state.core) !== 6) throw new Error(`${target}: the GI core module tables are missing (found ${state.core} of 6); deploy core first`);
    const pending = MIGRATIONS.filter((m) => !state.applied.includes(m.name));
    if (plan) return { applied: [], pending: pending.map((m) => m.name) };
    for (const m of pending) {
      // One transaction per file: schema, search_path and the migration record commit together or not at all.
      await db.sql(`begin;
create schema if not exists ${SCHEMA};
set local search_path to ${SCHEMA}, public;
create table if not exists ${SCHEMA}.gi_schema_migrations (name text primary key, applied_at timestamptz not null default now());
${m.sql}
insert into ${SCHEMA}.gi_schema_migrations (name) values (${q(m.name)});
commit;`, { write: true });
    }
    // gi-core/008: the Auth endpoint the database asks to verify tokens. Both values are public (URL and publishable
    // key). On the local stack the database reaches Auth through the Docker network, not through the host port.
    const [{ j: has008 }] = await db.sql(`select json_build_object('ok', to_regclass('gi_branding_private.auth_endpoint') is not null) as j`);
    if (has008.ok) {
      const authUrl = target === 'local' ? `http://supabase_kong_${localProjectId()}:8000` : db.keys.url;
      await db.sql(`insert into gi_branding_private.auth_endpoint (url, publishable_key) values (${q(authUrl)}, ${q(db.keys.publishableKey)})
        on conflict (singleton) do update set url = excluded.url, publishable_key = excluded.publishable_key;`, { write: true });
    }
    // The logo bucket must be private with its limits, also if it existed before (002 does not overwrite it).
    const [{ j: bucket }] = await db.sql(`select coalesce((select json_build_object('public', public, 'size', file_size_limit, 'types', allowed_mime_types) from storage.buckets where id = 'gi-branding-assets'), 'null'::json) as j`);
    if (!bucket || bucket.public !== false || Number(bucket.size) !== 262144 || JSON.stringify([...(bucket.types ?? [])].sort()) !== JSON.stringify(['image/png', 'image/svg+xml'])) {
      throw new Error(`${target}: bucket gi-branding-assets is not private with 256 KiB and svg/png only: ${JSON.stringify(bucket)}`);
    }
    // The API role logs in with a password generated here; re-deploying keeps it (rotate with --rotate-api-password).
    // Only a SCRAM-SHA-256 verifier crosses to the server (never the password, which would reach its statement logs),
    // and the secret file is written only after the role accepted it, so file and role never disagree.
    // Whoever holds the password can change the role's password and its stored session defaults, global or per
    // database (PostgreSQL allows it; its connection limit it cannot change: measured). Every deploy restores exactly
    // the default of 003 (statement_timeout 8 s, nothing per database) and the limit of 30, and re-applies the
    // password of the secret file only when the server rejects it (28P01). A working password is left alone: a new
    // verifier for the same password made the gi-dev pooler refuse it for a moment (28P01, measured); any other
    // failure (network, connection limit) stops the deploy instead. The tests read the limit and the defaults back.
    const rotate = process.argv.includes('--rotate-api-password');
    const existing = secretFile(target, 'branding-api.json').value;
    let file = secretFile(target, 'branding-api.json').file;
    const logsIn = async (password) => {
      const p = apiPool(target, password, 1);
      try { await p.query('select 1'); return true; } catch (e) { if (e?.code === '28P01') return false; throw e; } finally { await p.end().catch(() => {}); }
    };
    if (!existing || rotate || pending.some((m) => m.name.endsWith('_api_role.sql')) || !(await logsIn(existing.password))) {
      const password = existing && !rotate ? existing.password : randomBytes(24).toString('base64url');
      await db.sql(`alter role ${API_ROLE} with login password ${q(scramVerifier(password))};`, { write: true });
      if (!existing || rotate) file = writeSecret(target, 'branding-api.json', { role: API_ROLE, password }).file;
    }
    {
      await db.sql(`alter role ${API_ROLE} connection limit 30; do $$ begin execute format('alter role ${API_ROLE} in database %I reset all', current_database()); end $$; alter role ${API_ROLE} reset all; alter role ${API_ROLE} set statement_timeout = '8s';`, { write: true });
    }
    return { applied: pending.map((m) => m.name), pending: [], secretFile: file };
  } finally { await db.end(); }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const target = parseTarget(process.argv);
  if (target === 'gi-dev' && process.argv.includes('--pin-ca')) {
    const { pinGiDevCa } = await import('./target.mjs');
    const ca = await pinGiDevCa();
    console.log(`CA raíz fijada: ${ca.subject}\n  SHA-256 ${ca.fingerprint256}, vence ${ca.validTo}\n  ${ca.file}`);
    process.exit(0);
  }
  const plan = process.argv.includes('--plan');
  const r = await deploy(target, { plan });
  if (plan) console.log(`${target}: ${r.pending.length ? `pendientes ${r.pending.join(', ')}` : 'nada pendiente'}`);
  else {
    console.log(`${target}: ${r.applied.length ? `aplicadas ${r.applied.join(', ')}` : 'ya estaba al día'}`);
    console.log(`rol ${API_ROLE}: contraseña en ${r.secretFile} (local, fuera del repositorio)`);
  }
}

#!/usr/bin/env node
// Read-only check that the disposable core replica (packages/branding/test/fixtures/gi-core-replica.sql) matches
// what branding uses from the GI core module in gi-dev: columns (name, type, nullability), row level security and
// the policies (command, roles, expression) of the six core tables, and the grants to authenticated. A difference
// means the replica no longer proves anything about gi-dev and must be refreshed before validating there.
//   node scripts/gi-core/contract-check.mjs        (needs the local stack with the replica and the CLI session)
import { resolve } from 'node:path';
import { adminRunner } from './target.mjs';

const TABLES = ['tenants', 'user_profiles', 'memberships', 'roles', 'membership_roles', 'permissions'];
const list = TABLES.map((t) => `'${t}'`).join(', ');
const SQL = `select json_build_object(
  'columns', (select json_agg(json_build_object('t', c.relname, 'c', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'notnull', a.attnotnull) order by c.relname, a.attname)
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'core' and c.relname in (${list}) and a.attnum > 0 and not a.attisdropped),
  'rls', (select json_agg(json_build_object('t', c.relname, 'rls', c.relrowsecurity) order by c.relname)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'core' and c.relname in (${list})),
  'policies', (select json_agg(json_build_object('t', tablename, 'cmd', cmd, 'roles', roles::text, 'qual', regexp_replace(coalesce(qual, ''), '\\s+', ' ', 'g')) order by tablename, cmd, qual)
    from pg_policies where schemaname = 'core' and tablename in (${list})),
  'grants', (select json_agg(json_build_object('t', t, 'p', p) order by t, p) from unnest(array[${list}]) t, unnest(array['SELECT','INSERT','UPDATE','DELETE']) p
    where has_table_privilege('authenticated', format('core.%I', t), p))
) as j`;

export async function contractCheck() {
  const out = {};
  for (const t of ['local', 'gi-dev']) {
    const db = await adminRunner(t);
    try { out[t] = (await db.sql(SQL))[0].j; } finally { await db.end(); }
  }
  const diffs = [];
  for (const k of ['columns', 'rls', 'policies', 'grants']) {
    const norm = (x) => JSON.stringify(Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.localeCompare(q))));
    const a = new Set((out.local[k] ?? []).map(norm));
    const b = new Set((out['gi-dev'][k] ?? []).map(norm));
    for (const x of b) if (!a.has(x)) diffs.push(`${k}: only in gi-dev ${x}`);
    for (const x of a) if (!b.has(x)) diffs.push(`${k}: only in the replica ${x}`);
  }
  return { diffs, counts: Object.fromEntries(['columns', 'policies', 'grants'].map((k) => [k, out['gi-dev'][k]?.length ?? 0])) };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const { diffs, counts } = await contractCheck();
  if (diffs.length) { console.log(`DIFERENCIAS réplica ↔ gi-dev (${diffs.length}):`); for (const d of diffs) console.log(`  ${d}`); process.exit(1); }
  console.log(`PASS réplica = gi-dev en las seis tablas de core: ${counts.columns} columnas, ${counts.policies} políticas, ${counts.grants} permisos de authenticated`);
}

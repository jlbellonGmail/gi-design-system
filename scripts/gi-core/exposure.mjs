#!/usr/bin/env node
// Measures, read-only, what a login role's password gives on a target: the roles it can SET (directly), whether they
// bypass row level security, and for each one: every relation (table, view) it can read or write (schema USAGE plus a
// table privilege), the SECURITY DEFINER functions it can execute (they run with their owner's rights), the
// non-system functions it can execute, the schemas where it can CREATE, and TEMP on the database. Not covered:
// column-level grants and roles reached only by inheritance (the logins measured here inherit nothing). Compares the branding API's login role with PostgREST's (authenticator), the reference the residual risk
// of DESIGN-03 E3 is stated against.
//   node scripts/gi-core/exposure.mjs --target gi-dev [--out <file.json>]
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_ROLE, adminRunner, parseTarget } from './target.mjs';

const LOGINS = ['authenticator', API_ROLE];
// Who reaches gi_branding_private (the http extension, the Auth endpoint and the verified-token cache, gi-core/008):
// the roles that face clients and the branding roles. Table privileges count even without USAGE (a latent grant).
const PRIVATE = 'gi_branding_private';
const PRIVATE_ROLES = ['anon', 'authenticated', 'service_role', 'authenticator', API_ROLE, 'gi_branding_runtime', 'gi_branding_core_reader'];

export async function privateReach(db) {
  const [{ j }] = await db.sql(`select coalesce(json_agg(json_build_object('role', r.rolname,
  'usage', has_schema_privilege(r.oid, n.oid, 'usage'),
  'tablePrivileges', coalesce((select json_agg(c.relname || ':' || p order by c.relname, p) from pg_class c cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
     where c.relnamespace = n.oid and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege(r.oid, c.oid, p)), '[]'::json),
  'executableFunctions', (select count(*) from pg_proc f where f.pronamespace = n.oid and has_schema_privilege(r.oid, n.oid, 'usage') and has_function_privilege(r.oid, f.oid, 'execute')))
  order by r.rolname), '[]'::json) as j
from pg_roles r cross join pg_namespace n where n.nspname = '${PRIVATE}' and r.rolname in (${PRIVATE_ROLES.map((x) => `'${x}'`).join(', ')})`);
  return j;
}

export async function exposure(target) {
  const db = await adminRunner(target);
  try {
    const [{ j }] = await db.sql(`with logins(login) as (values ${LOGINS.map((l) => `('${l}')`).join(', ')}),
settable as (
  select l.login, g.rolname as role, g.rolbypassrls as bypassrls
  from logins l join pg_roles u on u.rolname = l.login
  join pg_auth_members a on a.member = u.oid and a.set_option
  join pg_roles g on g.oid = a.roleid
),
reach as (
  select s.login, s.role, n.nspname as schema, count(*) as relations
  from settable s cross join pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'v', 'm', 'p', 'f') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_toast%'
    and has_schema_privilege(s.role, n.oid, 'usage') and has_table_privilege(s.role, c.oid, 'select, insert, update, delete')
  group by s.login, s.role, n.nspname
),
funcs as (
  select s.login, s.role, n.nspname as schema, p.proname as name, p.prosecdef as definer, pg_get_userbyid(p.proowner) as owner
  from settable s cross join pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_toast%'
    and has_schema_privilege(s.role, n.oid, 'usage') and has_function_privilege(s.role, p.oid, 'execute')
)
select json_agg(json_build_object('login', l.login,
  'canLogin', (select rolcanlogin from pg_roles where rolname = l.login),
  'settableRoles', coalesce((select json_agg(json_build_object('role', s.role, 'bypassrls', s.bypassrls,
    'relationsBySchema', coalesce((select json_object_agg(r.schema, r.relations order by r.schema) from reach r where r.login = s.login and r.role = s.role), '{}'::json),
    'functionsBySchema', coalesce((select json_object_agg(x.schema, x.n order by x.schema) from (select schema, count(*) as n from funcs f where f.login = s.login and f.role = s.role group by schema) x), '{}'::json),
    'definerFunctions', coalesce((select json_agg(f.schema || '.' || f.name || ' (owner ' || f.owner || ')' order by f.schema, f.name) from funcs f where f.login = s.login and f.role = s.role and f.definer), '[]'::json),
    'createOnSchemas', coalesce((select json_agg(n.nspname order by n.nspname) from pg_namespace n where n.nspname not like 'pg\\_%' and n.nspname <> 'information_schema' and has_schema_privilege(s.role, n.oid, 'create')), '[]'::json),
    'tempOnDatabase', has_database_privilege(s.role, current_database(), 'temp'))
    order by s.role) from settable s where s.login = l.login), '[]'::json)) order by l.login) as j
from logins l`);
    return { logins: j, privateSchema: await privateReach(db) };
  } finally { await db.end(); }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const target = parseTarget(process.argv);
  const result = { target, measuredAt: new Date().toISOString(), method: 'pg_auth_members (SET option, direct) + per settable role: has_schema_privilege(usage) with has_table_privilege(select|insert|update|delete) and has_function_privilege(execute); has_schema_privilege(create); has_database_privilege(temp); read-only', ...(await exposure(target)) };
  const i = process.argv.indexOf('--out');
  if (i > 0) writeFileSync(process.argv[i + 1], `${JSON.stringify(result, null, 2)}\n`);
  for (const r of result.privateSchema) console.log(`${PRIVATE} ${r.role}: USAGE ${r.usage ? 'sí' : 'no'}; tablas ${r.tablePrivileges.join(', ') || 'ninguna'}; funciones alcanzables ${r.executableFunctions}`);
  for (const l of result.logins) {
    console.log(`${l.login}${l.canLogin ? '' : ' (sin LOGIN)'}:`);
    for (const r of l.settableRoles) {
      const total = Object.values(r.relationsBySchema).reduce((a, b) => a + Number(b), 0);
      console.log(`  SET ROLE ${r.role}${r.bypassrls ? ' (BYPASSRLS)' : ''}: ${total} relaciones en ${Object.keys(r.relationsBySchema).length} esquema(s) — ${Object.entries(r.relationsBySchema).map(([s, n]) => `${s} ${n}`).join(', ') || 'ninguna'}`);
      const fns = Object.values(r.functionsBySchema).reduce((a, b) => a + Number(b), 0);
      console.log(`    funciones ejecutables ${fns} (${Object.entries(r.functionsBySchema).map(([s, n]) => `${s} ${n}`).join(', ') || 'ninguna'}); SECURITY DEFINER: ${r.definerFunctions.length ? r.definerFunctions.join(', ') : 'ninguna'}; CREATE en: ${r.createOnSchemas.join(', ') || 'ningún esquema'}; TEMP: ${r.tempOnDatabase ? 'sí' : 'no'}`);
    }
  }
}

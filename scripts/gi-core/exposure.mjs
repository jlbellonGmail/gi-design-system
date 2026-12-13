#!/usr/bin/env node
// Measures, read-only, what a login role's password gives on a target: the roles it can SET, whether they bypass
// row level security, and every relation each one can read or write (schema USAGE plus a table privilege), per
// schema. Compares the branding API's login role with PostgREST's (authenticator), the reference the residual risk
// of DESIGN-03 E3 is stated against.
//   node scripts/gi-core/exposure.mjs --target gi-dev [--out <file.json>]
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_ROLE, adminRunner, parseTarget } from './target.mjs';

const LOGINS = ['authenticator', API_ROLE];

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
)
select json_agg(json_build_object('login', l.login,
  'canLogin', (select rolcanlogin from pg_roles where rolname = l.login),
  'settableRoles', coalesce((select json_agg(json_build_object('role', s.role, 'bypassrls', s.bypassrls,
    'relationsBySchema', coalesce((select json_object_agg(r.schema, r.relations order by r.schema) from reach r where r.login = s.login and r.role = s.role), '{}'::json))
    order by s.role) from settable s where s.login = l.login), '[]'::json)) order by l.login) as j
from logins l`);
    return j;
  } finally { await db.end(); }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const target = parseTarget(process.argv);
  const result = { target, measuredAt: new Date().toISOString(), method: 'pg_auth_members (SET option) + has_schema_privilege(usage) + has_table_privilege(select|insert|update|delete) per settable role, read-only', logins: await exposure(target) };
  const i = process.argv.indexOf('--out');
  if (i > 0) writeFileSync(process.argv[i + 1], `${JSON.stringify(result, null, 2)}\n`);
  for (const l of result.logins) {
    console.log(`${l.login}${l.canLogin ? '' : ' (sin LOGIN)'}:`);
    for (const r of l.settableRoles) {
      const total = Object.values(r.relationsBySchema).reduce((a, b) => a + Number(b), 0);
      console.log(`  SET ROLE ${r.role}${r.bypassrls ? ' (BYPASSRLS)' : ''}: ${total} relaciones en ${Object.keys(r.relationsBySchema).length} esquema(s) — ${Object.entries(r.relationsBySchema).map(([s, n]) => `${s} ${n}`).join(', ') || 'ninguna'}`);
    }
  }
}

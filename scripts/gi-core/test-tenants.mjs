#!/usr/bin/env node
// Two TEST tenants in the GI core module for validating branding isolation, with four FICTITIOUS users:
//   admin.a  branding:manage in tenant A      viewer.a  member of A without branding:manage
//   admin.b  branding:manage in tenant B      outsider  signed-in user without any membership
// Tenant ids are fixed (so cleanup touches nothing else) and the names say they are tests. Passwords are random,
// regenerated on every run and written only to the target's secret folder (local: supabase/.temp/gi-core,
// gi-dev: ~/.gi/gi-dev), never printed. Users are created with the Auth admin API (secret key in memory only).
//   node scripts/gi-core/test-tenants.mjs --target local | gi-dev
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { adminRunner, parseTarget, writeSecret } from './target.mjs';

export const TEST_TENANTS = {
  a: { id: '0e300000-0000-4000-8000-00000000000a', name: 'E3 prueba — Tenant A (ficticio)' },
  b: { id: '0e300000-0000-4000-8000-00000000000b', name: 'E3 prueba — Tenant B (ficticio)' },
};
/** Names of the test roles in core.roles (per test tenant). */
export const TEST_ROLE_NAMES = { admin: 'Administración de marca (prueba E3)', viewer: 'Consulta (prueba E3)' };
export const TEST_USERS = [
  { key: 'admin.a', email: 'admin.a@e3-prueba.gi.example', tenant: 'a', manage: true },
  { key: 'viewer.a', email: 'viewer.a@e3-prueba.gi.example', tenant: 'a', manage: false },
  { key: 'admin.b', email: 'admin.b@e3-prueba.gi.example', tenant: 'b', manage: true },
  { key: 'outsider', email: 'outsider@e3-prueba.gi.example', tenant: null, manage: false },
];
export const TEST_EMAIL = /@e3-prueba\.gi\.example$/;
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

export async function authAdmin(keys) {
  // New secret keys (sb_secret_…) go in apikey only: the hosted gateway rejects them as a Bearer token.
  const headers = { apikey: keys.secretKey, 'content-type': 'application/json' };
  const call = async (path, init = {}) => {
    const r = await fetch(`${keys.url}/auth/v1/admin${path}`, { ...init, headers });
    if (!r.ok && r.status !== 404) throw new Error(`Auth admin ${init.method ?? 'GET'} ${path.split('?')[0]}: ${r.status}`);
    return r.status === 404 ? undefined : r.json();
  };
  return {
    async list() { const out = []; for (let page = 1; ; page++) { const r = await call(`/users?page=${page}&per_page=200`); out.push(...(r?.users ?? [])); if (!r?.users?.length || r.users.length < 200) return out; } },
    create: (email, password) => call('/users', { method: 'POST', body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { fictitious: true, purpose: 'GI Design System E3 test' } }) }),
    setPassword: (id, password) => call(`/users/${id}`, { method: 'PUT', body: JSON.stringify({ password }) }),
    remove: (id) => call(`/users/${id}`, { method: 'DELETE' }),
  };
}

export async function seedTestTenants(target) {
  const db = await adminRunner(target);
  try {
    const auth = await authAdmin(db.keys);
    const existing = await auth.list();
    const users = [];
    for (const u of TEST_USERS) {
      const password = randomBytes(15).toString('base64url');
      const found = existing.find((x) => x.email === u.email);
      const id = found ? (await auth.setPassword(found.id, password), found.id) : (await auth.create(u.email, password)).id;
      users.push({ ...u, id, password });
    }
    const sql = [`begin;`];
    for (const t of Object.values(TEST_TENANTS)) sql.push(`insert into core.tenants (id, name) values (${q(t.id)}, ${q(t.name)}) on conflict (id) do update set name = excluded.name, active = true;`);
    for (const t of Object.values(TEST_TENANTS)) {
      sql.push(`insert into core.roles (tenant_id, name, permission_codes) values (${q(t.id)}, ${q(TEST_ROLE_NAMES.admin)}, '["branding:manage"]') on conflict (tenant_id, name) do update set permission_codes = excluded.permission_codes, active = true;`);
      sql.push(`insert into core.roles (tenant_id, name, permission_codes) values (${q(t.id)}, ${q(TEST_ROLE_NAMES.viewer)}, '[]') on conflict (tenant_id, name) do update set permission_codes = excluded.permission_codes, active = true;`);
    }
    for (const u of users) {
      sql.push(`insert into core.user_profiles (external_subject, display_name) values (${q(u.id)}, ${q(`${u.key} (ficticio, prueba E3)`)}) on conflict (external_subject) do update set active = true;`);
      if (!u.tenant) continue;
      const tid = TEST_TENANTS[u.tenant].id;
      sql.push(`insert into core.memberships (user_id, tenant_id) select id, ${q(tid)} from core.user_profiles where external_subject = ${q(u.id)} on conflict (user_id, tenant_id) do update set active = true;`);
      sql.push(`delete from core.membership_roles where membership_id = (select m.id from core.memberships m join core.user_profiles p on p.id = m.user_id where p.external_subject = ${q(u.id)} and m.tenant_id = ${q(tid)});`);
      sql.push(`insert into core.membership_roles (membership_id, role_id) select m.id, r.id from core.memberships m join core.user_profiles p on p.id = m.user_id join core.roles r on r.tenant_id = m.tenant_id
        where p.external_subject = ${q(u.id)} and m.tenant_id = ${q(tid)} and r.name = ${q(u.manage ? TEST_ROLE_NAMES.admin : TEST_ROLE_NAMES.viewer)};`);
    }
    sql.push('commit;');
    await db.sql(sql.join('\n'), { write: true });
    const secret = writeSecret(target, 'test-users.json', { note: 'Usuarios FICTICIOS de prueba E3. Contraseñas aleatorias, regeneradas en cada ejecución.', tenants: TEST_TENANTS, users });
    return { users: users.map(({ password: _p, ...u }) => u), file: secret.file };
  } finally { await db.end(); }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const target = parseTarget(process.argv);
  const r = await seedTestTenants(target);
  for (const u of r.users) console.log(`${u.email.padEnd(34)} ${u.tenant ? `${u.manage ? 'branding:manage' : 'consulta'} en ${TEST_TENANTS[u.tenant].name}` : 'sin membresía'}`);
  console.log(`contraseñas: ${r.file} (local, fuera del repositorio)`);
}

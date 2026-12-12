#!/usr/bin/env node
// Prepares the LOCAL Supabase stack for the pilot: branding migrations (base + Supabase variant), the private
// logo bucket, and FICTITIOUS users with tenant memberships. Passwords are random, regenerated on every run and
// written only to supabase/.temp/gi-demo-users.json (ignored by Git). Idempotent.
//   node scripts/supabase/seed.mjs
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { MIGRATIONS_DIR, SUPABASE_MIGRATIONS_DIR, applyMigrations } from '@gi/branding';
import { root, supabaseStatus } from './status.mjs';

export const DEMO_USERS = [
  { email: 'admin.teal@fixture-teal.example', tenantId: 'fixture-teal', role: 'branding-admin' },
  { email: 'viewer.teal@fixture-teal.example', tenantId: 'fixture-teal', role: 'viewer' },
  { email: 'admin.sun@fixture-sun.example', tenantId: 'fixture-sun', role: 'branding-admin' },
];

export async function seed() {
  const s = supabaseStatus();
  const db = new pg.Client({ connectionString: s.dbUrl });
  await db.connect();
  const client = { exec: (sql) => db.query(sql), query: (sql, p) => db.query(sql, p) };
  const applied = [...await applyMigrations(client, MIGRATIONS_DIR), ...await applyMigrations(client, SUPABASE_MIGRATIONS_DIR, 'supabase/')];
  const admin = { apikey: s.secretKey, authorization: `Bearer ${s.secretKey}`, 'content-type': 'application/json' };
  const list = await (await fetch(`${s.url}/auth/v1/admin/users?per_page=1000`, { headers: admin })).json();
  const users = [];
  for (const u of DEMO_USERS) {
    const password = randomBytes(15).toString('base64url');
    const existing = (list.users ?? []).find((x) => x.email === u.email);
    const r = existing
      ? await fetch(`${s.url}/auth/v1/admin/users/${existing.id}`, { method: 'PUT', headers: admin, body: JSON.stringify({ password }) })
      : await fetch(`${s.url}/auth/v1/admin/users`, { method: 'POST', headers: admin, body: JSON.stringify({ email: u.email, password, email_confirm: true, user_metadata: { fictitious: true } }) });
    if (!r.ok) throw new Error(`Auth admin ${r.status}: ${await r.text()}`);
    const id = (await r.json()).id;
    await db.query('insert into gi_tenant_member (tenant_id, user_id, role) values ($1, $2, $3) on conflict (tenant_id, user_id) do update set role = excluded.role', [u.tenantId, id, u.role]);
    users.push({ ...u, id, password });
  }
  await db.end();
  mkdirSync(join(root, 'supabase/.temp'), { recursive: true });
  writeFileSync(join(root, 'supabase/.temp/gi-demo-users.json'), `${JSON.stringify({ note: 'Usuarios FICTICIOS del stack Supabase local. Contraseñas aleatorias, regeneradas en cada seed.', users }, null, 2)}\n`);
  return { applied, users };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const { applied, users } = await seed();
  console.log(`migraciones aplicadas: ${applied.length ? applied.join(', ') : 'ninguna (ya estaban)'}`);
  for (const u of users) console.log(`${u.email}  ${u.role} de ${u.tenantId}`);
  console.log('contraseñas: supabase/.temp/gi-demo-users.json (local, ignorado por Git)');
}

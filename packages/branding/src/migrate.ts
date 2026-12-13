// Applies the SQL migrations shipped with this package, in order, recording them in gi_schema_migrations.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface MigrationClient { exec(sql: string): Promise<unknown>; query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> }

export const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
/** The Supabase variant (auth membership policies and Storage), applied after the base set on Supabase only. */
export const SUPABASE_MIGRATIONS_DIR = join(MIGRATIONS_DIR, 'supabase');
/**
 * The GI core variant (Supabase gi-dev): applied after the base set, both inside GI_BRANDING_SCHEMA (the caller sets
 * search_path to it), with memberships and roles read from the existing core module instead of gi_tenant_member.
 */
export const GI_CORE_MIGRATIONS_DIR = join(MIGRATIONS_DIR, 'gi-core');
export const GI_BRANDING_SCHEMA = 'gi_branding';
/**
 * The role the GI core variant's API runs each transaction as (migrations/gi-core/004): privileges only on the
 * gi_branding tables and its membership functions. The API's login role can SET it and nothing else.
 */
export const GI_BRANDING_RUNTIME_ROLE = 'gi_branding_runtime';

/** `prefix` namespaces the recorded names of a second set (for example 'supabase/'). */
export async function applyMigrations(db: MigrationClient, dir = MIGRATIONS_DIR, prefix = ''): Promise<string[]> {
  await db.exec('create table if not exists gi_schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const done = new Set((await db.query<{ name: string }>('select name from gi_schema_migrations')).rows.map((r) => r.name));
  const applied: string[] = [];
  for (const f of readdirSync(dir).filter((x) => /^\d{3}_.+\.sql$/.test(x)).sort()) {
    const name = prefix + f;
    if (done.has(name)) continue;
    await db.exec(`begin;\n${readFileSync(join(dir, f), 'utf8')}\ninsert into gi_schema_migrations (name) values ('${name.replace(/'/g, "''")}');\ncommit;`);
    applied.push(name);
  }
  return applied;
}

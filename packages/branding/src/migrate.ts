// Applies the SQL migrations shipped with this package, in order, recording them in gi_schema_migrations.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface MigrationClient { exec(sql: string): Promise<unknown>; query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> }

export async function applyMigrations(db: MigrationClient, dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')): Promise<string[]> {
  await db.exec('create table if not exists gi_schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const done = new Set((await db.query<{ name: string }>('select name from gi_schema_migrations')).rows.map((r) => r.name));
  const applied: string[] = [];
  for (const f of readdirSync(dir).filter((x) => /^\d{3}_.+\.sql$/.test(x)).sort()) {
    if (done.has(f)) continue;
    await db.exec(`begin;\n${readFileSync(join(dir, f), 'utf8')}\ninsert into gi_schema_migrations (name) values ('${f.replace(/'/g, "''")}');\ncommit;`);
    applied.push(f);
  }
  return applied;
}

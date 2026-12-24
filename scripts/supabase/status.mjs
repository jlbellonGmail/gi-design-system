// Connection data of the LOCAL Supabase stack (supabase/config.jsonc, ports 554xx), read from the Supabase CLI at
// run time. Nothing here is versioned: the keys are the local development defaults the CLI generates.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function supabaseStatus() {
  const r = spawnSync('npx supabase status -o json', { cwd: root, encoding: 'utf8', shell: true });
  const text = (r.stdout ?? '').slice((r.stdout ?? '').indexOf('{'));
  let s;
  try { s = JSON.parse(text); } catch { s = undefined; }
  if (r.status !== 0 || !s?.API_URL) throw new Error('the local Supabase stack is not running: start it with `npx supabase start`');
  const local = (u) => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(u) || /@(127\.0\.0\.1|localhost):/.test(u);
  if (!local(s.API_URL) || !local(s.DB_URL)) throw new Error('refusing a non-local Supabase: these scripts only drive the local development stack');
  return { url: s.API_URL, dbUrl: s.DB_URL, publishableKey: s.PUBLISHABLE_KEY, secretKey: s.SECRET_KEY };
}

/** Environment for the dev server's branding API in Supabase mode. */
export const brandingEnv = (s) => ({ GI_BRANDING_BACKEND: 'supabase', GI_SUPABASE_URL: s.url, GI_SUPABASE_PUBLISHABLE_KEY: s.publishableKey, GI_SUPABASE_DB_URL: s.dbUrl });

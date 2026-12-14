// Targets of the GI core variant of branding (packages/branding/migrations/gi-core):
//  - "local": the disposable replica on the LOCAL Supabase stack (supabase/config.jsonc), core replica included.
//  - "gi-dev": the Supabase project gi-dev, reached ONLY through the Supabase CLI session the operator already has
//    (`supabase login`). Administrative SQL goes through `supabase db query --remote`; the API keys are read with
//    `supabase projects api-keys` into memory and never written or printed. The branding API itself connects as the
//    restricted role gi_branding_api through the Session pooler, with a password generated on this machine and kept
//    in ~/.gi/gi-dev/ (outside every repository, readable only by the current user).
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { GI_BRANDING_RUNTIME_ROLE } from '@gi/branding';
import { root, supabaseStatus } from '../supabase/status.mjs';

export const GI_DEV = { ref: 'gletzbwuvmwjkmoufmyj', name: 'gi-dev', pooler: 'aws-0-sa-east-1.pooler.supabase.com', port: 5432 };
export const SCHEMA = 'gi_branding';
export const BUCKET = 'gi-branding-assets';
export const API_ROLE = 'gi_branding_api';
/** The only role API_ROLE can SET (migrations/gi-core/004), and the definer that reads core for it. */
export const RUNTIME_ROLE = GI_BRANDING_RUNTIME_ROLE;
export const CORE_READER_ROLE = 'gi_branding_core_reader';
const secretsDir = (target) => (target === 'gi-dev' ? join(homedir(), '.gi', 'gi-dev') : join(root, 'supabase', '.temp', 'gi-core'));

/** Reads or creates a small JSON secret file; on Windows the ACL is reduced to the current user. */
export function secretFile(target, name, create) {
  const dir = secretsDir(target);
  const file = join(dir, name);
  if (existsSync(file)) return { file, value: JSON.parse(readFileSync(file, 'utf8')) };
  if (!create) return { file, value: undefined };
  mkdirSync(dir, { recursive: true });
  // The folder is restricted first, so the file never exists with a wider ACL; then the file itself.
  restrict(dir, true);
  const value = create();
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  restrict(file, false);
  return { file, value };
}
/** Owner-only access to a secret file or folder; fails loudly instead of leaving an inherited ACL. */
function restrict(path, dir) {
  if (process.platform !== 'win32') { chmodSync(path, dir ? 0o700 : 0o600); return; }
  const user = process.env.USERNAME;
  if (!user) throw new Error(`cannot restrict ${path}: USERNAME is not set`);
  const r = spawnSync('icacls', [path, '/inheritance:r', '/grant:r', `${user}:${dir ? '(OI)(CI)F' : 'F'}`], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`icacls ${path} failed (exit ${r.status}): ${(r.stderr || r.stdout || '').trim()}`);
}
export const writeSecret = (target, name, value) => { rmSync(join(secretsDir(target), name), { force: true }); return secretFile(target, name, () => value); };

/**
 * TLS for the gi-dev pooler, always verified (chain and host name). Supabase signs its database certificates with
 * its own root CA, which is not in the system store: it is pinned in ~/.gi/gi-dev/supabase-root-ca.pem by
 * pinGiDevCa() (or given with GI_DEV_PG_CA, e.g. the file downloaded from the dashboard's SSL configuration).
 */
const CA_FILE = () => process.env.GI_DEV_PG_CA ?? join(secretsDir('gi-dev'), 'supabase-root-ca.pem');
function giDevTls() {
  if (!existsSync(CA_FILE())) throw new Error(`gi-dev: no pinned Supabase root CA at ${CA_FILE()}; run node scripts/gi-core/deploy.mjs --target gi-dev --pin-ca`);
  return { ca: readFileSync(CA_FILE(), 'utf8'), rejectUnauthorized: true, servername: GI_DEV.pooler };
}

/**
 * Trust on first use of Supabase's root CA: reads the chain the pooler presents, keeps its self-signed root only if
 * it is a Supabase CA, and then proves that a strictly verified connection works with it. Returns subject and
 * SHA-256 fingerprint so the operator can compare them with the certificate the dashboard offers.
 */
export async function pinGiDevCa() {
  const { X509Certificate } = await import('node:crypto');
  const c = new pg.Client({ host: GI_DEV.pooler, port: GI_DEV.port, database: 'postgres', user: `${API_ROLE}.${GI_DEV.ref}`, password: 'x', ssl: { rejectUnauthorized: false, servername: GI_DEV.pooler }, connectionTimeoutMillis: 20000 });
  let root;
  c.on('error', () => {});
  const grab = () => { let cert = c.connection?.stream?.getPeerCertificate?.(true); while (cert && cert.issuerCertificate && cert.issuerCertificate !== cert) cert = cert.issuerCertificate; if (cert?.raw) root = cert; };
  c.connection?.stream?.on?.('secureConnect', grab);
  await c.connect().catch(() => undefined);
  grab();
  await c.end().catch(() => undefined);
  if (!root) throw new Error('gi-dev: could not read the pooler certificate chain');
  const x = new X509Certificate(root.raw);
  if (x.subject !== x.issuer || !/O=Supabase/.test(x.subject)) throw new Error(`gi-dev: unexpected root ${x.subject}`);
  mkdirSync(secretsDir('gi-dev'), { recursive: true });
  writeFileSync(join(secretsDir('gi-dev'), 'supabase-root-ca.pem'), x.toString());
  return { subject: x.subject.replace(/\n/g, ', '), fingerprint256: x.fingerprint256, validTo: x.validTo, file: join(secretsDir('gi-dev'), 'supabase-root-ca.pem') };
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
function cli(args, input) {
  const r = spawnSync(npx, ['--no-install', 'supabase', ...args], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', input, maxBuffer: 64 << 20 });
  return r;
}

/** Admin SQL on gi-dev through the operator's CLI session. Returns the rows of the last statement. */
function remoteSql(sql, { write }) {
  const file = join(tmpdir(), `gi-core-${process.pid}-${randomBytes(4).toString('hex')}.sql`);
  writeFileSync(file, sql, { mode: 0o600 });
  try {
    const r = cli(['db', 'query', `--remote=${GI_DEV.ref}`, ...(write ? ['--yes'] : ['--read-only']), '--output-format', 'json', '-f', file]);
    const out = r.stdout ?? '';
    const start = out.indexOf('{');
    let j;
    try { j = JSON.parse(out.slice(start)); } catch { j = undefined; }
    if (r.status !== 0 || !j || j._tag === 'Error' || j.error) throw new Error(`gi-dev SQL failed: ${JSON.stringify(j?.error ?? (r.stderr || out).trim().split('\n').slice(-3))}`);
    if (typeof j.rows === 'string') throw new Error('gi-dev SQL: unexpected compact rows; wrap the query in json_agg');
    return j.rows ?? [];
  } finally { rmSync(file, { force: true }); }
}

/** API keys of gi-dev, in memory only. The secret key is revealed only when asked for (admin scripts). */
export function giDevKeys({ secret = true } = {}) {
  const r = cli(['projects', 'api-keys', '--project-ref', GI_DEV.ref, ...(secret ? ['--reveal'] : []), '-o', 'json']);
  const out = r.stdout ?? '';
  const keys = JSON.parse(out.slice(out.indexOf('[')));
  const pick = (type) => keys.find((k) => k.type === type)?.api_key;
  const publishableKey = pick('publishable');
  const secretKey = secret ? pick('secret') : undefined;
  if (r.status !== 0 || !publishableKey || (secret && !secretKey)) throw new Error('could not read the gi-dev API keys with the Supabase CLI session (run `npx supabase login`)');
  return { url: `https://${GI_DEV.ref}.supabase.co`, publishableKey, secretKey };
}

/**
 * An admin SQL runner for the target. `sql(text, {write})` runs a script and returns the last statement's rows;
 * queries that return rows must aggregate them into ONE row (json_agg) so both runners parse them the same way.
 */
export async function adminRunner(target) {
  if (target === 'local') {
    const s = supabaseStatus();
    const db = new pg.Client({ connectionString: s.dbUrl });
    await db.connect();
    return {
      target, keys: { url: s.url, publishableKey: s.publishableKey, secretKey: s.secretKey },
      async sql(text) { const r = await db.query(text); const last = Array.isArray(r) ? r.at(-1) : r; return last?.rows ?? []; },
      end: () => db.end(),
    };
  }
  if (target === 'gi-dev') {
    return {
      target, keys: giDevKeys(),
      async sql(text, { write = false } = {}) { return remoteSql(text, { write }); },
      end: async () => {},
    };
  }
  throw new Error(`unknown target ${target} (local | gi-dev)`);
}

/**
 * Environment for the dev server's branding API on a GI core target: the publishable key (public by design), the
 * restricted API role and, on gi-dev, the pinned CA. Never the secret key.
 */
export function brandingApiEnv(target) {
  const { value } = secretFile(target, 'branding-api.json');
  if (!value) throw new Error(`${target}: deploy first (node scripts/gi-core/deploy.mjs --target ${target})`);
  const common = { GI_BRANDING_BACKEND: 'supabase', GI_BRANDING_SCHEMA: SCHEMA, GI_BRANDING_BUCKET: BUCKET, GI_BRANDING_DB_ROLE: RUNTIME_ROLE };
  if (target === 'local') {
    const s = supabaseStatus();
    return { ...common, GI_SUPABASE_URL: s.url, GI_SUPABASE_PUBLISHABLE_KEY: s.publishableKey, GI_SUPABASE_DB_URL: s.dbUrl.replace(/\/\/[^@]+@/, `//${API_ROLE}:${encodeURIComponent(value.password)}@`) };
  }
  giDevTls();
  const k = giDevKeys({ secret: false });
  return { ...common, GI_SUPABASE_URL: k.url, GI_SUPABASE_PUBLISHABLE_KEY: k.publishableKey, GI_SUPABASE_DB_URL: `postgresql://${API_ROLE}.${GI_DEV.ref}:${encodeURIComponent(value.password)}@${GI_DEV.pooler}:${GI_DEV.port}/postgres`, GI_SUPABASE_DB_CA: CA_FILE(), GI_SUPABASE_DB_SERVERNAME: GI_DEV.pooler };
}

/**
 * Pool of the branding API: the restricted role gi_branding_api, never an administrator. On gi-dev through the
 * Session pooler over TLS.
 */
export function apiPool(target, password, max = 4) {
  if (target === 'local') {
    const s = supabaseStatus();
    return new pg.Pool({ connectionString: s.dbUrl.replace(/\/\/[^@]+@/, `//${API_ROLE}:${encodeURIComponent(password)}@`), max });
  }
  return new pg.Pool({ host: GI_DEV.pooler, port: GI_DEV.port, database: 'postgres', user: `${API_ROLE}.${GI_DEV.ref}`, password, max, ssl: giDevTls() });
}

export function parseTarget(argv) {
  const i = argv.indexOf('--target');
  const t = i > 0 ? argv[i + 1] : 'local';
  if (!['local', 'gi-dev'].includes(t)) { console.error('--target local | gi-dev'); process.exit(2); }
  return t;
}

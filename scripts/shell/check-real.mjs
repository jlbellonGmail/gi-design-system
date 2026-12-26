#!/usr/bin/env node
// DESIGN-04: the running Shell demo against real identity (local Supabase, GI core variant) and real Reference data.
//   npm run demo:shell -- --identity branding --reference real   &&   node scripts/shell/check-real.mjs
// Writes acceptance/evidence/design-04-real-local.json: statuses and counts only, never passwords, cookies or tokens.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../supabase/status.mjs';

const file = JSON.parse(readFileSync(join(root, 'supabase/.temp/gi-core/test-users.json'), 'utf8'));
const list = Array.isArray(file) ? file : file.users ?? Object.entries(file).map(([key, v]) => ({ key, ...(typeof v === 'string' ? { password: v } : v) }));
const user = (k) => {
  const u = list.find((x) => x.key === k || x.email?.startsWith(`${k}@`));
  if (!u) throw new Error(`test user ${k} not found (run scripts/gi-core/test-tenants.mjs)`);
  return { email: u.email ?? `${k}@e3-prueba.gi.example`, password: u.password };
};
const base = process.env.GI_SHELL_URL ?? 'http://127.0.0.1:4200';
const call = (path, { cookie, body, context } = {}) => fetch(base + path, {
  method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(90_000),
  headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(context ? { 'x-gi-context': context } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

const TENANT = { 'admin.a': '0e300000-0000-4000-8000-00000000000a', 'admin.b': '0e300000-0000-4000-8000-00000000000b' };
const results = [];
const failures = [];
const check = (who, name, actual, expected) => {
  results.push({ who, check: name, expected, actual });
  if (actual !== expected) failures.push(`${who} ${name}: ${actual} != ${expected}`);
};
for (const who of ['admin.a', 'admin.b', 'outsider']) {
  const login = await call('/api/shell/login', { body: user(who) });
  check(who, 'login', login.status, 200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  const res = await call('/api/shell/context', { cookie });
  check(who, 'context', res.status, who === 'outsider' ? 403 : 200);
  if (res.ok) {
    const ctx = await res.json();
    check(who, 'identity source', ctx.sources.identity, 'branding');
    check(who, 'reference source', ctx.sources.reference, 'http');
    check(who, 'own tenant', ctx.tenant.tenantId, TENANT[who]);
    const countries = await call('/api/modules/countries/v1/countries?status=all', { cookie, context: ctx.contextId });
    check(who, 'countries status', countries.status, 200);
    check(who, 'countries count', (await countries.json()).data?.length, 249);
    const other = TENANT[who === 'admin.a' ? 'admin.b' : 'admin.a'];
    check(who, 'other tenant theme', (await call(`/api/shell/themes/${other}/active`, { cookie })).status, 403);
    check(who, 'switch to other tenant', (await call('/api/shell/tenant', { cookie, body: { tenantId: other } })).status, 403);
    results.push({ who, check: 'own theme (404: nothing published)', actual: (await call(`/api/shell/themes/${ctx.tenant.tenantId}/active`, { cookie })).status });
  }
  check(who, 'logout', (await call('/api/shell/logout', { cookie, body: {} })).status, 200);
  check(who, 'context after logout', (await call('/api/shell/context', { cookie })).status, 401);
}
const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
const evidence = { design: 'DESIGN-04', target: 'local', identity: 'branding (local Supabase)', reference: 'GI-COMMON-REFERENCE API', ranAt: new Date().toISOString(), commit, status: failures.length ? 'FAIL' : 'PASS', failures, results };
writeFileSync(join(root, 'acceptance/evidence/design-04-real-local.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(evidence.status, `${results.length} checks`, failures.join('; '));
process.exitCode = failures.length ? 1 : 0;

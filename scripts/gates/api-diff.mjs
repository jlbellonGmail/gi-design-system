#!/usr/bin/env node
// G09 public API and token value diff. Snapshot = every published token name with its type and CSS variable,
// every CSS declaration of every scope of every bundled theme, and the runtime exports of the public packages.
// Removed names, changed types and removed exports are BREAKING for a minor/patch release.
//   node scripts/gates/api-diff.mjs            compare dist with contracts/baseline/api.json → evidence
//   node scripts/gates/api-diff.mjs --write    record the current dist as the baseline (only for a reviewed version)
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// GI_EVIDENCE_DIR redirects the evidence of a verification run (scripts/gates/isolated.mjs); the versioned
// evidence in acceptance/evidence is written by scripts/gates/run.mjs.
const evidenceDir = process.env.GI_EVIDENCE_DIR ? resolve(process.env.GI_EVIDENCE_DIR) : join(root, 'acceptance/evidence');

/** Parses the flat rules our compiler emits ("selector { decl; decl }", optionally inside one @media). */
export function cssDeclarations(css) {
  const out = {};
  const walk = (text, prefix) => {
    const re = /(@media[^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}|([^{}@]+)\{([^{}]*)\}/g;
    for (const m of text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(re)) {
      if (m[1]) { walk(m[2], `${prefix}${m[1].trim()} `); continue; }
      const sel = `${prefix}${m[3].trim().replace(/\s+/g, ' ')}`;
      for (const d of m[4].split(';')) {
        const i = d.indexOf(':');
        if (i > 0) (out[sel] ??= {})[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
    }
  };
  walk(css, '');
  return out;
}

export async function snapshot(dir = root) {
  const dist = join(dir, 'packages/tokens/dist');
  const tokens = {};
  const index = JSON.parse(readFileSync(join(dist, 'themes/index.json'), 'utf8'));
  const css = {};
  for (const tenant of Object.keys(index).sort()) {
    const m = JSON.parse(readFileSync(join(dist, index[tenant].manifest.replace(/^themes\//, 'themes/')), 'utf8'));
    const base = join(dist, 'themes', tenant, `r${m.brandRevision}`);
    for (const [key, a] of Object.entries(m.artifacts).sort()) {
      const text = readFileSync(join(base, a.path), 'utf8');
      if (a.mediaType === 'text/css') css[`${tenant}:${key}`] = cssDeclarations(text);
      else if (key === 'tokens/light/standard') for (const [name, t] of Object.entries(JSON.parse(text))) tokens[name] ??= { type: t.$type };
    }
  }
  const pub = await import(pathToFileURL(join(dist, 'tokens.js')).href);
  for (const [name, v] of Object.entries(pub.cssVar)) if (tokens[name.split('#')[0]]) (tokens[name] ??= { type: tokens[name.split('#')[0]].type }).css = v;
  const exports = {};
  for (const [pkg, file] of [['@gi/tokens', 'packages/tokens/dist/tokens.js'], ['@gi/theme-engine', 'packages/theme-engine/dist/index.js'], ['@gi/components', 'packages/components/dist/index.js']]) {
    exports[pkg] = Object.keys(await import(pathToFileURL(join(dir, file)).href)).sort();
  }
  const version = JSON.parse(readFileSync(join(dir, 'packages/tokens/package.json'), 'utf8')).version;
  return { version, tokens: Object.fromEntries(Object.entries(tokens).sort()), css, exports };
}

export function diff(base, cur) {
  const r = { removedTokens: [], addedTokens: [], typeChanged: [], cssChanged: [], removedExports: [], addedExports: [], valueChanges: 0 };
  for (const n of Object.keys(base.tokens)) {
    if (!(n in cur.tokens)) r.removedTokens.push(n);
    else if (base.tokens[n].type !== cur.tokens[n].type || base.tokens[n].css !== cur.tokens[n].css) r.typeChanged.push(n);
  }
  for (const n of Object.keys(cur.tokens)) if (!(n in base.tokens)) r.addedTokens.push(n);
  for (const file of new Set([...Object.keys(base.css), ...Object.keys(cur.css)])) {
    const a = base.css[file] ?? {}, b = cur.css[file] ?? {};
    for (const sel of new Set([...Object.keys(a), ...Object.keys(b)])) {
      for (const prop of new Set([...Object.keys(a[sel] ?? {}), ...Object.keys(b[sel] ?? {})])) {
        const x = a[sel]?.[prop], y = b[sel]?.[prop];
        if (x !== y) { r.cssChanged.push({ file, selector: sel, property: prop, from: x ?? null, to: y ?? null }); r.valueChanges++; }
      }
    }
  }
  for (const pkg of new Set([...Object.keys(base.exports), ...Object.keys(cur.exports)])) {
    for (const e of base.exports[pkg] ?? []) if (!(cur.exports[pkg] ?? []).includes(e)) r.removedExports.push(`${pkg}:${e}`);
    for (const e of cur.exports[pkg] ?? []) if (!(base.exports[pkg] ?? []).includes(e)) r.addedExports.push(`${pkg}:${e}`);
  }
  const breaking = [...r.removedTokens.map((n) => `token removed: ${n}`), ...r.typeChanged.map((n) => `token type/variable changed: ${n}`), ...r.removedExports.map((e) => `export removed: ${e}`)];
  return { ...r, breaking };
}

export const major = (v) => Number(String(v).split('.')[0]);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cur = await snapshot();
  const file = join(root, 'contracts/baseline/api.json');
  if (process.argv.includes('--write')) {
    writeFileSync(file, `${JSON.stringify(cur, null, 1)}\n`);
    console.log(`baseline written for ${cur.version}: ${Object.keys(cur.tokens).length} token names, ${Object.keys(cur.css).length} CSS artifacts`);
  } else {
    const base = JSON.parse(readFileSync(file, 'utf8'));
    const d = diff(base, cur);
    const allowed = major(cur.version) > major(base.version);
    const status = d.breaking.length && !allowed ? 'FAIL' : 'PASS';
    mkdirSync(evidenceDir, { recursive: true });
    writeFileSync(join(evidenceDir, 'g09-api-diff.json'), `${JSON.stringify({ status, baseline: base.version, current: cur.version, summary: { removedTokens: d.removedTokens.length, addedTokens: d.addedTokens.length, typeChanged: d.typeChanged.length, valueChanges: d.valueChanges, removedExports: d.removedExports.length, addedExports: d.addedExports.length }, breaking: d.breaking, addedTokens: d.addedTokens, addedExports: d.addedExports, cssChanged: d.cssChanged.slice(0, 500) }, null, 2)}\n`);
    console.log(`G09 api diff ${base.version} → ${cur.version}: ${status}; breaking ${d.breaking.length}, value changes ${d.valueChanges}, added tokens ${d.addedTokens.length}`);
    if (status === 'FAIL') process.exit(1);
  }
}

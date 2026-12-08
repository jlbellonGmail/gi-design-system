// GI governance over DTCG documents: layer ownership and authoring conventions (DESIGN-03 §5–§7).
// These rules are separate from DTCG validity: a valid DTCG document can still be refused by the catalog.
import { isObject, isTokenObject, type JsonObject, type ResolvedToken } from '@gi/dtcg';
import type { ThemeError } from './errors.ts';

export interface Ownership {
  layers: Record<string, { order: number; owner: 'gi' | 'tenant'; may: string[]; required?: string[] }>;
  protected: { paths: string[] };
}
export interface Conventions {
  extensionNamespace: string;
  tiers: string[];
  segmentPattern: string;
  dependencies: Record<string, string[]>;
  public: string[];
  forbiddenSegments: { tiers: string[]; segments: string[]; patterns: string[] };
  output: { cssPrefix: string; cssScopeAttribute: string; contextAttributes: Record<string, string>; colorAxes: string[]; layerAxes: string[] };
}

/** Matches a dotted path against a pattern where '*' is one segment and '**' any (possibly empty) suffix. */
export function matches(pattern: string, path: readonly string[]): boolean {
  const p = pattern.split('.');
  const go = (i: number, j: number): boolean => {
    if (i === p.length) return j === path.length;
    if (p[i] === '**') return i === p.length - 1 ? true : [...Array(path.length - j + 1).keys()].some((k) => go(i + 1, j + k));
    if (j === path.length) return false;
    return (p[i] === '*' || p[i] === path[j]) && go(i + 1, j + 1);
  };
  return go(0, 0);
}

/** Token paths declared by a document (no resolution; groups and $-properties skipped). */
export function tokenPaths(doc: JsonObject, prefix: string[] = []): { path: string[]; token: JsonObject }[] {
  const out: { path: string[]; token: JsonObject }[] = [];
  for (const [k, v] of Object.entries(doc)) {
    if (k.startsWith('$') || !isObject(v)) continue;
    if (isTokenObject(v)) out.push({ path: [...prefix, k], token: v });
    else out.push(...tokenPaths(v, [...prefix, k]));
  }
  return out;
}

const ALIAS = /^\{([^{}]+)\}$/;

/**
 * Checks that a layer document only writes paths its layer owns. Writing outside the set is an error even if a
 * later layer would correct it (§7). Tenant layers may not touch protected paths, and brand-role values must be
 * aliases to the brand or neutral palettes.
 */
export function checkLayer(doc: JsonObject, layer: string, ownership: Ownership, conventions: Conventions, file = layer): ThemeError[] {
  const rule = ownership.layers[layer];
  if (!rule) return [{ code: 'INVALID_SPEC', path: file, messageKey: 'theme.layer.unknown', detail: layer }];
  const errors: ThemeError[] = [];
  const meta = (doc.$extensions as JsonObject | undefined)?.[conventions.extensionNamespace] as JsonObject | undefined;
  if (meta?.layer !== undefined && meta.layer !== layer) errors.push({ code: 'INVALID_SPEC', path: file, messageKey: 'theme.layer.mismatch', detail: `${String(meta.layer)} ≠ ${layer}` });
  const paths = tokenPaths(doc);
  for (const { path, token } of paths) {
    const id = path.join('.');
    if (!rule.may.some((m) => matches(m, path))) errors.push({ code: 'OVERRIDE_FORBIDDEN', path: id, messageKey: 'theme.override.forbidden', detail: `${layer} → ${id}` });
    else if (rule.owner === 'tenant' && ownership.protected.paths.some((m) => matches(m, path))) errors.push({ code: 'OVERRIDE_FORBIDDEN', path: id, messageKey: 'theme.override.protected', detail: id });
    if (rule.owner === 'tenant' && path[1] === 'color' && path[2] === 'role') {
      const m = typeof token.$value === 'string' ? ALIAS.exec(token.$value) : null;
      if (!m || !/^ref\.color\.(brand|neutral)\.[a-z0-9-]+$/.test(m[1]!)) errors.push({ code: 'OVERRIDE_FORBIDDEN', path: id, messageKey: 'theme.override.role-target', detail: String(JSON.stringify(token.$value)) });
    }
  }
  const declared = new Set(paths.map((p) => p.path.join('.')));
  for (const r of rule.required ?? []) if (!declared.has(r)) errors.push({ code: 'ALIAS_MISSING', path: r, messageKey: 'theme.brand.required', detail: r });
  return errors;
}

/** Authoring conventions on the resolved graph: tiers, segment syntax, dependency direction, public names. */
export function checkConventions(tokens: Map<string, ResolvedToken>, c: Conventions): ThemeError[] {
  const errors: ThemeError[] = [];
  const seg = new RegExp(c.segmentPattern);
  const patterns = c.forbiddenSegments.patterns.map((p) => new RegExp(p));
  for (const t of tokens.values()) {
    const tier = t.path[0]!;
    if (!c.tiers.includes(tier)) { errors.push({ code: 'INVALID_SPEC', path: t.id, messageKey: 'theme.convention.tier', detail: tier }); continue; }
    for (const s of t.path) if (!seg.test(s)) errors.push({ code: 'INVALID_SPEC', path: t.id, messageKey: 'theme.convention.segment', detail: s });
    if (c.forbiddenSegments.tiers.includes(tier)) {
      for (const s of t.path.slice(1)) if (c.forbiddenSegments.segments.includes(s) || patterns.some((p) => p.test(s))) errors.push({ code: 'INVALID_SPEC', path: t.id, messageKey: 'theme.convention.forbidden-segment', detail: s });
    }
    for (const dep of t.dependencies) {
      const depTier = dep.split('.')[0]!;
      if (!(c.dependencies[tier] ?? []).includes(depTier)) errors.push({ code: 'INVALID_SPEC', path: t.id, messageKey: 'theme.convention.dependency', detail: `${t.id} → ${dep}` });
    }
  }
  return errors;
}

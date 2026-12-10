// Compiles one brand revision into immutable artifacts (DESIGN-03 §7, §9, §10):
// ownership → DTCG resolution of every context permutation → conventions and name collisions →
// axis independence (CSS cascade equivalence) → contrast pairs on emitted sRGB → CSS/JSON → manifest.
import { contrastRatio, permutations, resolve, stableStringify, type ColorValue, type Diagnostic, type JsonObject, type JsonValue, type ResolvedToken, type ResolverInputs } from '@gi/dtcg';
import { loadThemeResolver, type Catalog } from './catalog.ts';
import type { ThemeError } from './errors.ts';
import { checkConventions, checkLayer } from './governance.ts';
import { codeName, cssName, findCollisions, type Collision } from './naming.ts';
import { cssDeclarations, quantize } from './values.ts';

export type Scheme = 'light' | 'dark';
export type Contrast = 'standard' | 'high';
export type Density = 'comfortable' | 'compact';

export interface ThemeArtifact { path: string; mediaType: 'text/css' | 'application/json'; sha256: string; integrity: string; bytes: number }
/** Brand asset keys a manifest may carry (tenant logos, one per scheme). */
export const ASSET_KEYS = ['logo/light', 'logo/dark'] as const;
export type AssetKey = (typeof ASSET_KEYS)[number];
export type AssetMediaType = 'image/svg+xml' | 'image/png';
/** A content-addressed brand asset: `sha256` is also its id in the tenant's asset store. */
export interface ThemeAsset { path: string; mediaType: AssetMediaType; sha256: string; integrity: string; bytes: number; alt: string }
export interface ThemeManifestV1 {
  schemaVersion: 1;
  tenantId: string;
  brandRevision: number;
  status: 'provisional' | 'fixture' | 'approved' | 'tenant';
  tokenVersion: string;
  tokenContractMajor: number;
  engineRange: string;
  profileVersion: string;
  contentHash: string;
  contexts: Record<'scheme' | 'contrast' | 'density' | 'script' | 'motion', string[]>;
  defaults: { scheme: Scheme; contrast: Contrast; density: Density };
  artifacts: Record<string, ThemeArtifact>;
  /** Optional brand assets (logos); their hashes are part of contentHash. */
  assets?: Partial<Record<AssetKey, ThemeAsset>>;
}

export interface ContrastResult { context: string; fg: string; bg: string; kind: string; ratio: number; threshold: number; pass: boolean }

export interface CompileInput {
  catalog: Catalog;
  tenantId: string;
  revision: number;
  /** Brand-ref layer document (DTCG). */
  brand: JsonObject;
  status: ThemeManifestV1['status'];
  defaults?: ThemeManifestV1['defaults'];
  /** Brand assets already validated by their owner (the branding service) and their alternative text. */
  assets?: Partial<Record<AssetKey, { content: Uint8Array; mediaType: AssetMediaType; alt: string }>>;
}

export interface CompileResult {
  ok: boolean;
  errors: ThemeError[];
  manifest?: ThemeManifestV1;
  /** Artifact contents by manifest path. */
  files: Map<string, string>;
  contrast: ContrastResult[];
  /** Public declarations per context key "scheme/contrast/density/script/motion" (oracle for tests and adapters). */
  declarations: Map<string, Map<string, string>>;
  /** Public resolved tokens per color context (scheme/contrast), other axes at defaults. */
  tokens: Map<string, Map<string, ResolvedToken>>;
  /** All permutations' resolved public tokens, keyed like declarations. */
  resolved: Map<string, Map<string, ResolvedToken>>;
}

const AXES = ['scheme', 'contrast', 'density', 'script', 'motion'] as const;
const keyOf = (p: ResolverInputs) => AXES.map((a) => p[a]).join('/');

function fromDiagnostics(list: Diagnostic[]): ThemeError[] {
  return list.filter((d) => d.severity === 'error').map((d) => ({
    code: d.code === 'REF_CYCLE' || d.code === 'EXTENDS_CYCLE' ? 'ALIAS_CYCLE' : d.code.startsWith('REF_') ? 'ALIAS_MISSING' : d.code.startsWith('INPUT_') ? 'UNKNOWN_CONTEXT' : 'INVALID_SPEC',
    path: d.path, messageKey: `dtcg.${d.code}`, detail: d.message,
  }));
}

async function digest(alg: 'SHA-256' | 'SHA-384', data: string | Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(alg, (typeof data === 'string' ? new TextEncoder().encode(data) : data) as BufferSource));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

export async function compileTheme(input: CompileInput): Promise<CompileResult> {
  const { catalog, tenantId, revision, brand } = input;
  const { ownership, conventions, contrastPairs } = catalog.contracts;
  const out: CompileResult = { ok: false, errors: [], files: new Map(), contrast: [], declarations: new Map(), tokens: new Map(), resolved: new Map() };
  const fail = (errors: ThemeError[]) => { out.errors.push(...errors); return out; };

  // 1. Ownership of the tenant layer.
  const own = checkLayer(brand, 'brand-ref', ownership, conventions, 'brand');
  if (own.length) return fail(own);

  // 2. Load the resolver and resolve every permutation.
  const loaded = await loadThemeResolver(catalog, brand);
  if (!loaded.ok) return fail(fromDiagnostics(loaded.diagnostics));
  const defaults: ResolverInputs = Object.fromEntries([...loaded.modifiers.values()].map((m) => [m.name, m.default!]));
  const missingAxis = AXES.filter((a) => !loaded.modifiers.has(a) || !loaded.modifiers.get(a)!.default);
  if (missingAxis.length) return fail(missingAxis.map((a) => ({ code: 'INVALID_SPEC', messageKey: 'theme.resolver.axis', detail: a })));
  const perms = permutations(loaded);
  const isPublic = (t: ResolvedToken) => conventions.public.includes(t.path[0]!);
  let baseIds: string[] | undefined;
  for (const p of perms) {
    const r = resolve(loaded, p);
    if (!r.ok) return fail(fromDiagnostics(r.diagnostics));
    const ids = [...r.tokens.keys()];
    if (!baseIds) {
      baseIds = ids;
      const conv = checkConventions(r.tokens, conventions);
      if (conv.length) return fail(conv);
    } else if (ids.join('\n') !== baseIds.join('\n')) {
      const extra = ids.filter((i) => !baseIds!.includes(i));
      return fail([{ code: 'UNKNOWN_TOKEN', messageKey: 'theme.context.token-set', detail: `${keyOf(p)}: ${extra.slice(0, 5).join(', ') || 'tokens missing'}` }]);
    }
    out.resolved.set(keyOf(p), new Map([...r.tokens].filter(([, t]) => isPublic(t))));
  }

  // 3. Declarations and collisions (CSS custom properties, including composite sub-properties; Kotlin/Swift ids).
  const sample = out.resolved.get(keyOf(defaults))!;
  const cssEntries: { id: string; name: string }[] = [];
  const codeEntries: { id: string; name: string }[] = [];
  for (const t of sample.values()) {
    for (const suffix of Object.keys(cssDeclarations(t.type, t.value))) cssEntries.push({ id: suffix ? `${t.id}#${suffix.slice(1)}` : t.id, name: cssName(t.path, conventions.output.cssPrefix) + suffix });
    codeEntries.push({ id: t.id, name: codeName(t.path) });
  }
  const collisions: Collision[] = [...findCollisions(cssEntries, 'css'), ...findCollisions(codeEntries, 'kotlin/swift')];
  if (collisions.length) return fail(collisions.map((c) => ({ code: 'INVALID_SPEC', path: c.ids.join(' | '), messageKey: 'theme.naming.collision', detail: `${c.target}: ${c.name}` })));
  for (const [k, tokens] of out.resolved) {
    const decl = new Map<string, string>();
    for (const t of tokens.values()) for (const [suffix, v] of Object.entries(cssDeclarations(t.type, t.value))) decl.set(cssName(t.path, conventions.output.cssPrefix) + suffix, v);
    out.declarations.set(k, decl);
  }

  // 4. Axis independence: simulate the CSS cascade and require it to equal every resolved permutation.
  const at = (over: ResolverInputs) => out.declarations.get(keyOf({ ...defaults, ...over }))!;
  const base = at({});
  const schemes = [...loaded.modifiers.get('scheme')!.contexts.keys()];
  const contrasts = [...loaded.modifiers.get('contrast')!.contexts.keys()];
  const colorNames = new Set<string>();
  for (const s of schemes) for (const c of contrasts) for (const [n, v] of at({ scheme: s, contrast: c })) if (base.get(n) !== v) colorNames.add(n);
  const layerDeltas = new Map<string, Map<string, string>>();
  const crossing: string[] = [];
  for (const axis of conventions.output.layerAxes) {
    for (const value of loaded.modifiers.get(axis)!.contexts.keys()) {
      if (value === defaults[axis]) continue;
      const delta = new Map<string, string>();
      for (const [n, v] of at({ [axis]: value })) if (base.get(n) !== v) { if (colorNames.has(n)) crossing.push(`${axis}=${value}: ${n}`); else delta.set(n, v); }
      layerDeltas.set(`${axis}/${value}`, delta);
    }
  }
  if (crossing.length) return fail(crossing.map((d) => ({ code: 'UNSUPPORTED_CAPABILITY', messageKey: 'theme.axes.crossing', detail: d })));
  for (const p of perms) {
    const sim = new Map(base);
    for (const axis of conventions.output.layerAxes) if (p[axis] !== defaults[axis]) for (const [n, v] of layerDeltas.get(`${axis}/${p[axis]}`)!) sim.set(n, v);
    const color = at({ scheme: p.scheme!, contrast: p.contrast! });
    for (const n of colorNames) sim.set(n, color.get(n)!);
    const actual = out.declarations.get(keyOf(p))!;
    const diff = [...actual].filter(([n, v]) => sim.get(n) !== v).map(([n]) => n);
    if (diff.length) return fail([{ code: 'UNSUPPORTED_CAPABILITY', messageKey: 'theme.axes.not-independent', detail: `${keyOf(p)}: ${diff.slice(0, 5).join(', ')}` }]);
  }

  // 5. Contrast pairs in every publishable color context, on the emitted sRGB bytes, unrounded.
  const contrastErrors: ThemeError[] = [];
  for (const s of schemes) for (const c of contrasts) {
    const tokens = out.resolved.get(keyOf({ ...defaults, scheme: s, contrast: c }))!;
    out.tokens.set(`${s}/${c}`, tokens);
    for (const pair of contrastPairs.pairs) {
      const fg = tokens.get(pair.fg), bg = tokens.get(pair.bg);
      if (!fg || !bg || fg.type !== 'color' || bg.type !== 'color') { contrastErrors.push({ code: 'UNKNOWN_TOKEN', path: `${pair.fg} / ${pair.bg}`, messageKey: 'theme.contrast.pair-unknown' }); continue; }
      const q = (t: ResolvedToken): ColorValue => { const x = quantize(t.value as unknown as ColorValue); return { colorSpace: 'srgb', components: [x.r / 255, x.g / 255, x.b / 255], alpha: x.alpha }; };
      const ratio = contrastRatio(q(fg), q(bg));
      const threshold = contrastPairs.thresholds[pair.kind][c as Contrast];
      const pass = ratio >= threshold;
      out.contrast.push({ context: `${s}/${c}`, fg: pair.fg, bg: pair.bg, kind: pair.kind, ratio, threshold, pass });
      if (!pass) contrastErrors.push({ code: 'CONTRAST_FAILED', path: `${pair.fg} / ${pair.bg}`, messageKey: 'theme.contrast.failed', detail: `${s}/${c} ${ratio.toFixed(3)} < ${threshold}` });
    }
  }
  if (contrastErrors.length) return fail(contrastErrors);

  // 6. Artifacts.
  const attr = conventions.output.contextAttributes;
  const scope = `[${conventions.output.cssScopeAttribute}="${tenantId}"]`;
  const block = (selector: string, decl: Iterable<[string, string]>, indent = '') =>
    `${indent}${selector} {\n${[...decl].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([n, v]) => `${indent}  ${n}: ${v};`).join('\n')}\n${indent}}\n`;
  const header = `/* GI theme ${tenantId} r${revision} · tokens ${catalog.tokenVersion} · ${input.status}${input.status === 'provisional' ? ' (paleta NO aprobada)' : input.status === 'fixture' ? ' (marca ficticia de pruebas)' : ''}. Generado; no editar. */\n`;
  const files: { key: string; base: string; ext: 'css' | 'json'; content: string }[] = [];

  let baseCss = header + block(scope, [...base].filter(([n]) => !colorNames.has(n)));
  for (const [k, delta] of layerDeltas) {
    if (!delta.size) continue;
    const [axis, value] = k.split('/') as [string, string];
    baseCss += block(`${scope}[${attr[axis]}="${value}"]`, delta);
    if (axis === 'motion' && value === 'reduced') baseCss += `@media (prefers-reduced-motion: reduce) {\n${block(`${scope}${scope}`, delta, '  ')}}\n`;
  }
  files.push({ key: 'base', base: 'base', ext: 'css', content: baseCss });

  const mq = { scheme: { light: '(not (prefers-color-scheme: dark))', dark: '(prefers-color-scheme: dark)' }, contrast: { standard: '(not (prefers-contrast: more))', high: '(prefers-contrast: more)' } } as const;
  for (const s of schemes) for (const c of contrasts) {
    const decl = [...at({ scheme: s, contrast: c })].filter(([n]) => colorNames.has(n));
    const sel = (sv: string, cv: string) => `${scope}[${attr.scheme}="${sv}"][${attr.contrast}="${cv}"]`;
    let css = header;
    const selectors = [sel(s, c)];
    if (s === defaults.scheme && c === defaults.contrast) selectors.push(`${scope}:not([${attr.scheme}])`);
    css += block(selectors.join(',\n'), decl);
    // No-JS / SSR fallback: "system" follows the OS preference via media queries.
    css += `@media ${mq.scheme[s as Scheme]} {\n${block(sel('system', c), decl, '  ')}}\n`;
    css += `@media ${mq.contrast[c as Contrast]} {\n${block(sel(s, 'system'), decl, '  ')}}\n`;
    css += `@media ${mq.scheme[s as Scheme]} and ${mq.contrast[c as Contrast]} {\n${block(sel('system', 'system'), decl, '  ')}}\n`;
    files.push({ key: `color/${s}/${c}`, base: `color.${s}.${c}`, ext: 'css', content: css });
    const json: Record<string, JsonValue> = {};
    for (const t of out.tokens.get(`${s}/${c}`)!.values()) json[t.id] = { $type: t.type, $value: t.value, ...(t.description ? { $description: t.description } : {}) } as JsonValue;
    files.push({ key: `tokens/${s}/${c}`, base: `tokens.${s}.${c}`, ext: 'json', content: stableStringify(json) });
  }

  const artifacts: Record<string, ThemeArtifact> = {};
  for (const f of files) {
    const sha = hex(await digest('SHA-256', f.content));
    const path = `${f.base}.${sha.slice(0, 12)}.${f.ext}`;
    artifacts[f.key] = { path, mediaType: f.ext === 'css' ? 'text/css' : 'application/json', sha256: sha, integrity: `sha384-${b64(await digest('SHA-384', f.content))}`, bytes: new TextEncoder().encode(f.content).length };
    out.files.set(path, f.content);
  }
  const assets: Partial<Record<AssetKey, ThemeAsset>> = {};
  for (const key of ASSET_KEYS) {
    const a = input.assets?.[key];
    if (!a) continue;
    const sha = hex(await digest('SHA-256', a.content));
    const ext = a.mediaType === 'image/svg+xml' ? 'svg' : 'png';
    assets[key] = { path: `${key.replace('/', '-')}.${sha.slice(0, 12)}.${ext}`, mediaType: a.mediaType, sha256: sha, integrity: `sha384-${b64(await digest('SHA-384', a.content))}`, bytes: a.content.length, alt: a.alt };
  }
  const hasAssets = Object.keys(assets).length > 0;
  const contexts = Object.fromEntries(AXES.map((a) => [a, [...loaded.modifiers.get(a)!.contexts.keys()]])) as ThemeManifestV1['contexts'];
  // Assets enter the hash only when present, so manifests without them keep their previous contentHash.
  const contentHash = `sha256-${hex(await digest('SHA-256', stableStringify({ tenantId, revision, tokenVersion: catalog.tokenVersion, artifacts: Object.fromEntries(Object.entries(artifacts).map(([k, a]) => [k, a.sha256])), ...(hasAssets ? { assets: Object.fromEntries(Object.entries(assets).map(([k, a]) => [k, { sha256: a.sha256, alt: a.alt }])) } : {}) })))}`;
  out.manifest = {
    schemaVersion: 1, tenantId, brandRevision: revision, status: input.status,
    tokenVersion: catalog.tokenVersion, tokenContractMajor: catalog.tokenContractMajor, engineRange: catalog.engineRange, profileVersion: catalog.profileVersion,
    contentHash, contexts,
    defaults: input.defaults ?? { scheme: defaults.scheme as Scheme, contrast: defaults.contrast as Contrast, density: defaults.density as Density },
    artifacts,
    ...(hasAssets ? { assets } : {}),
  };
  out.ok = true;
  return out;
}

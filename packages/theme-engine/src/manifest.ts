// Runtime validation of ThemeManifestV1. Mirrors contracts/schemas/theme-manifest.schema.json without a
// schema library (engine budget); a parity test runs both against the same valid and invalid fixtures.
import { AXES, ThemeError, type ThemeContext, type ThemeManifestV1 } from './types.ts';

export const ENGINE_VERSION = '0.1.0';
export const TOKEN_CONTRACT_MAJOR = 1;

const TENANT = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const RANGE = /^>=((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)) <((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/;
const KEY = /^(base|color\/(light|dark)\/(standard|high)|tokens\/(light|dark)\/(standard|high))$/;
const PATH = /^[a-z0-9][a-z0-9.-]{0,127}\.(css|json)$/;
const HEX64 = /^[0-9a-f]{64}$/;
const VALUE = /^[a-z][a-z0-9-]{0,31}$/;

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const only = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).every((k) => keys.includes(k));
const int = (v: unknown, min: number) => Number.isInteger(v) && (v as number) >= min;

/** Returns the first structural problem, or undefined when the manifest is well formed. */
export function manifestProblem(m: unknown): string | undefined {
  if (!obj(m)) return 'manifest';
  if (!only(m, ['schemaVersion', 'tenantId', 'brandRevision', 'status', 'tokenVersion', 'tokenContractMajor', 'engineRange', 'profileVersion', 'contentHash', 'contexts', 'defaults', 'artifacts', 'assets'])) return 'unknown property';
  if (m.schemaVersion !== 1) return 'schemaVersion';
  if (typeof m.tenantId !== 'string' || !TENANT.test(m.tenantId)) return 'tenantId';
  if (!int(m.brandRevision, 1)) return 'brandRevision';
  if (m.status !== undefined && !['provisional', 'fixture', 'approved', 'tenant'].includes(m.status as string)) return 'status';
  if (typeof m.tokenVersion !== 'string' || !SEMVER.test(m.tokenVersion)) return 'tokenVersion';
  if (!int(m.tokenContractMajor, 0)) return 'tokenContractMajor';
  if (typeof m.engineRange !== 'string' || !RANGE.test(m.engineRange)) return 'engineRange';
  if (typeof m.profileVersion !== 'string' || !m.profileVersion || m.profileVersion.length > 40) return 'profileVersion';
  if (typeof m.contentHash !== 'string' || !/^sha256-[0-9a-f]{64}$/.test(m.contentHash)) return 'contentHash';
  const c = m.contexts;
  if (!obj(c) || !only(c, [...AXES])) return 'contexts';
  for (const a of AXES) {
    const v = c[a];
    if (!Array.isArray(v) || !v.length || new Set(v).size !== v.length || !v.every((x) => typeof x === 'string' && VALUE.test(x))) return `contexts.${a}`;
  }
  const d = m.defaults;
  if (!obj(d) || !only(d, ['scheme', 'contrast', 'density']) || !['light', 'dark'].includes(d.scheme as string) || !['standard', 'high'].includes(d.contrast as string) || !['comfortable', 'compact'].includes(d.density as string)) return 'defaults';
  const arts = m.artifacts;
  if (!obj(arts) || !Object.keys(arts).length || Object.keys(arts).length > 64) return 'artifacts';
  for (const [k, a] of Object.entries(arts)) {
    if (!KEY.test(k) || !obj(a) || !only(a, ['path', 'mediaType', 'sha256', 'integrity', 'bytes'])) return `artifacts.${k}`;
    if (typeof a.path !== 'string' || !PATH.test(a.path)) return `artifacts.${k}.path`;
    if (a.mediaType !== 'text/css' && a.mediaType !== 'application/json') return `artifacts.${k}.mediaType`;
    if (typeof a.sha256 !== 'string' || !HEX64.test(a.sha256)) return `artifacts.${k}.sha256`;
    if (a.integrity !== undefined && (typeof a.integrity !== 'string' || !/^sha384-[A-Za-z0-9+/]{64}$/.test(a.integrity))) return `artifacts.${k}.integrity`;
    if (!int(a.bytes, 1)) return `artifacts.${k}.bytes`;
  }
  const assets = m.assets;
  if (assets !== undefined) {
    if (!obj(assets) || !Object.keys(assets).length) return 'assets';
    for (const [k, a] of Object.entries(assets)) {
      const scheme = /^logo\/(light|dark)$/.exec(k)?.[1];
      if (!scheme || !obj(a) || !only(a, ['path', 'mediaType', 'sha256', 'integrity', 'bytes', 'alt'])) return `assets.${k}`;
      if (typeof a.path !== 'string' || !new RegExp(`^logo-${scheme}[.][0-9a-f]{12}[.](svg|png)$`).test(a.path)) return `assets.${k}.path`;
      if (a.mediaType !== 'image/svg+xml' && a.mediaType !== 'image/png') return `assets.${k}.mediaType`;
      if (typeof a.sha256 !== 'string' || !HEX64.test(a.sha256)) return `assets.${k}.sha256`;
      if (typeof a.integrity !== 'string' || !/^sha384-[A-Za-z0-9+/]{64}$/.test(a.integrity)) return `assets.${k}.integrity`;
      if (!int(a.bytes, 1) || (a.bytes as number) > 262144) return `assets.${k}.bytes`;
      if (typeof a.alt !== 'string' || !a.alt || a.alt.length > 120) return `assets.${k}.alt`;
    }
  }
  return undefined;
}

const cmp = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!; return 0; };

/** Validates shape and compatibility with this engine. Throws ThemeError. */
export function assertManifest(m: unknown): asserts m is ThemeManifestV1 {
  const p = manifestProblem(m);
  if (p) throw new ThemeError('INVALID_SPEC', 'theme.manifest.invalid', p);
  const mf = m as ThemeManifestV1;
  const r = RANGE.exec(mf.engineRange)!;
  if (mf.tokenContractMajor !== TOKEN_CONTRACT_MAJOR || cmp(ENGINE_VERSION, r[1]!) < 0 || cmp(ENGINE_VERSION, r[2]!) >= 0) throw new ThemeError('VERSION_INCOMPATIBLE', 'theme.manifest.incompatible', mf.engineRange);
  for (const key of ['base', `color/${mf.defaults.scheme}/${mf.defaults.contrast}`]) if (!mf.artifacts[key]) throw new ThemeError('INVALID_SPEC', 'theme.manifest.artifact-missing', key);
}

/** Validates a context against the manifest it targets. Throws ThemeError. */
export function assertContext(ctx: ThemeContext, m: ThemeManifestV1): void {
  if (ctx.tenantId !== m.tenantId || ctx.brandRevision !== m.brandRevision) throw new ThemeError('REVISION_CONFLICT', 'theme.context.revision', `${ctx.tenantId}/${ctx.brandRevision}`);
  for (const a of AXES) if (!m.contexts[a].includes(ctx[a])) throw new ThemeError('UNKNOWN_CONTEXT', 'theme.context.unknown', `${a}=${String(ctx[a])}`);
  if (!m.artifacts[`color/${ctx.scheme}/${ctx.contrast}`]) throw new ThemeError('ARTIFACT_UNAVAILABLE', 'theme.context.artifact', `${ctx.scheme}/${ctx.contrast}`);
}

/** Artifact keys a context needs: shared base layers plus its color context. */
export const artifactKeys = (ctx: Pick<ThemeContext, 'scheme' | 'contrast'>): string[] => ['base', `color/${ctx.scheme}/${ctx.contrast}`];

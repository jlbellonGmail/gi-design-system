// Public contracts of the GI Theme Engine (DESIGN-03 §8). The engine has no runtime dependencies.
export type Scheme = 'light' | 'dark';
export type Contrast = 'standard' | 'high';
export type Motion = 'standard' | 'reduced';
export type Density = 'comfortable' | 'compact';

export interface ThemeContext {
  tenantId: string;
  brandRevision: number;
  scheme: Scheme;
  contrast: Contrast;
  motion: Motion;
  density: Density;
  /** ISO 15924 script code in lower case, validated against the manifest. */
  script: string;
}

export interface ThemeArtifact { path: string; mediaType: 'text/css' | 'application/json'; sha256: string; integrity?: string; bytes: number }
/** Brand asset (tenant logo per scheme), content-addressed. Loaded only through `loadAsset`, which checks integrity. */
export interface ThemeAsset { path: string; mediaType: 'image/svg+xml' | 'image/png'; sha256: string; integrity: string; bytes: number; alt: string }
export type AssetKey = 'logo/light' | 'logo/dark';

export interface ThemeManifestV1 {
  schemaVersion: 1;
  tenantId: string;
  brandRevision: number;
  status?: 'provisional' | 'fixture' | 'approved' | 'tenant';
  tokenVersion: string;
  tokenContractMajor: number;
  engineRange: string;
  profileVersion: string;
  contentHash: string;
  contexts: { scheme: string[]; contrast: string[]; density: string[]; script: string[]; motion: string[] };
  defaults: { scheme: Scheme; contrast: Contrast; density: Density };
  artifacts: Record<string, ThemeArtifact>;
  assets?: Partial<Record<AssetKey, ThemeAsset>>;
}

export type ThemeErrorCode =
  | 'INVALID_SPEC' | 'UNKNOWN_CONTEXT' | 'UNKNOWN_TOKEN'
  | 'OVERRIDE_FORBIDDEN' | 'ALIAS_CYCLE' | 'ALIAS_MISSING'
  | 'UNSUPPORTED_CAPABILITY' | 'CONTRAST_FAILED'
  | 'VERSION_INCOMPATIBLE' | 'ARTIFACT_UNAVAILABLE'
  | 'INTEGRITY_MISMATCH' | 'REVISION_CONFLICT';

/** Error thrown and reported by the engine. messageKey is translated by the host. */
export class ThemeError extends Error {
  readonly code: ThemeErrorCode;
  readonly path: string | undefined;
  readonly messageKey: string;
  constructor(code: ThemeErrorCode, messageKey: string, path?: string) {
    super(`${code}: ${messageKey}${path ? ` (${path})` : ''}`);
    this.name = 'ThemeError';
    this.code = code;
    this.messageKey = messageKey;
    this.path = path;
  }
}

export const AXES = ['scheme', 'contrast', 'density', 'script', 'motion'] as const;
export type Axis = (typeof AXES)[number];
export const ATTR: Readonly<Record<Axis | 'theme', string>> = {
  theme: 'data-gi-theme', scheme: 'data-gi-scheme', contrast: 'data-gi-contrast', density: 'data-gi-density', script: 'data-gi-script', motion: 'data-gi-motion',
};

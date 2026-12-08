// Server entry: SSR helpers plus the portable core (no DOM access).
export { attributeString, renderThemeHead, scopeAttributes, snapshotJson, themeLinks } from './ssr.ts';
export { ENGINE_VERSION, assertContext, assertManifest, manifestProblem } from './manifest.ts';
export { UNKNOWN_SYSTEM, effectiveContext, scriptForLocale, type SystemSignals, type UserPreferences } from './preferences.ts';
export { ThemeError, type ThemeContext, type ThemeManifestV1 } from './types.ts';

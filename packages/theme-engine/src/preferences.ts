// Effective preferences (DESIGN-03 §7): user choice, OS signals and tenant defaults, with fixed precedence.
import type { Contrast, Density, Motion, Scheme, ThemeContext, ThemeManifestV1 } from './types.ts';

export interface UserPreferences {
  v: 1;
  scheme?: 'system' | Scheme;
  contrast?: 'system' | Contrast;
  motion?: 'system' | Motion;
  density?: Density;
}
/** OS signals; null when unknown (e.g. on the server). */
export interface SystemSignals { dark: boolean | null; moreContrast: boolean | null; reducedMotion: boolean | null }
export const UNKNOWN_SYSTEM: SystemSignals = { dark: null, moreContrast: null, reducedMotion: null };

/**
 * scheme: explicit user choice; "system" follows the OS when known; otherwise the tenant default; last fallback light.
 * contrast: user "high", or the OS asking for more contrast (unless the user explicitly chose standard), activates high;
 *   the tenant default applies only without a higher decision.
 * motion: a reduced request from the user or the OS always wins; the brand cannot override it.
 * density: user over tenant default.
 */
export function effectiveContext(m: ThemeManifestV1, user: UserPreferences | undefined, system: SystemSignals, script = 'latn'): ThemeContext {
  const u = user ?? { v: 1 };
  const scheme: Scheme = u.scheme === 'light' || u.scheme === 'dark' ? u.scheme
    : u.scheme === 'system' && system.dark !== null ? (system.dark ? 'dark' : 'light')
    : m.defaults.scheme ?? 'light';
  const contrast: Contrast = u.contrast === 'high' || (u.contrast !== 'standard' && system.moreContrast === true) ? 'high'
    : u.contrast === 'standard' ? 'standard' : m.defaults.contrast;
  const motion: Motion = u.motion === 'reduced' || system.reducedMotion === true ? 'reduced' : 'standard';
  const density: Density = u.density ?? m.defaults.density;
  return { tenantId: m.tenantId, brandRevision: m.brandRevision, scheme, contrast, motion, density, script: m.contexts.script.includes(script) ? script : 'latn' };
}

/** Script for a BCP 47 locale (Intl.Locale likely-subtags), restricted to what the theme declares. */
export function scriptForLocale(locale: string, declared: readonly string[]): string {
  try {
    const s = new Intl.Locale(locale).maximize().script?.toLowerCase() ?? 'latn';
    const mapped = s === 'hani' || s === 'hira' || s === 'kana' ? 'jpan' : s;
    return declared.includes(mapped) ? mapped : 'latn';
  } catch { return 'latn'; }
}

const KEY = (tenantId: string, userId: string) => `gi-theme-pref:v1:${tenantId}:${userId}`;
const isPrefs = (v: unknown): v is UserPreferences => {
  if (typeof v !== 'object' || v === null || (v as UserPreferences).v !== 1) return false;
  const p = v as Record<string, unknown>;
  const ok = (k: string, vals: string[]) => p[k] === undefined || vals.includes(p[k] as string);
  return Object.keys(p).every((k) => ['v', 'scheme', 'contrast', 'motion', 'density'].includes(k))
    && ok('scheme', ['system', 'light', 'dark']) && ok('contrast', ['system', 'standard', 'high']) && ok('motion', ['system', 'standard', 'reduced']) && ok('density', ['comfortable', 'compact']);
};

/** Versioned per-user, per-tenant preference storage. Never stores CSS or revisions; tolerates unavailable storage. */
export function readPreferences(storage: Pick<Storage, 'getItem'> | undefined, tenantId: string, userId: string): UserPreferences | undefined {
  try { const v = JSON.parse(storage?.getItem(KEY(tenantId, userId)) ?? 'null'); return isPrefs(v) ? v : undefined; } catch { return undefined; }
}
export function writePreferences(storage: Pick<Storage, 'setItem'> | undefined, tenantId: string, userId: string, prefs: UserPreferences): boolean {
  if (!isPrefs(prefs)) return false;
  try { storage?.setItem(KEY(tenantId, userId), JSON.stringify(prefs)); return !!storage; } catch { return false; }
}

const QUERIES = { dark: '(prefers-color-scheme: dark)', moreContrast: '(prefers-contrast: more)', reducedMotion: '(prefers-reduced-motion: reduce)' } as const;

/** Current OS signals. */
export function readSystem(win: Pick<Window, 'matchMedia'> | undefined): SystemSignals {
  if (!win?.matchMedia) return UNKNOWN_SYSTEM;
  return { dark: win.matchMedia(QUERIES.dark).matches, moreContrast: win.matchMedia(QUERIES.moreContrast).matches, reducedMotion: win.matchMedia(QUERIES.reducedMotion).matches };
}

/**
 * Listens to the OS signals the user's preferences depend on (only those), and returns a disposer.
 * Motion is always watched: an OS reduced-motion request wins over any choice.
 */
export function watchSystem(win: Pick<Window, 'matchMedia'>, user: UserPreferences | undefined, onChange: (s: SystemSignals) => void): () => void {
  const watched: (keyof typeof QUERIES)[] = ['reducedMotion'];
  if (user?.scheme === 'system') watched.push('dark');
  if (user?.contrast !== 'standard' && user?.contrast !== 'high') watched.push('moreContrast');
  const handler = () => onChange(readSystem(win));
  const lists = watched.map((k) => win.matchMedia(QUERIES[k]));
  for (const l of lists) l.addEventListener('change', handler);
  return () => { for (const l of lists) l.removeEventListener('change', handler); };
}

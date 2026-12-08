// Server rendering helpers. Pure functions of their inputs: no module state, so concurrent requests for different
// tenants cannot share or leak a theme (no singleton between SSR requests).
import { artifactKeys, assertContext } from './manifest.ts';
import { ATTR, AXES, type ThemeContext, type ThemeManifestV1 } from './types.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Attributes for the scope element, consistent with the CSS selectors. */
export function scopeAttributes(c: ThemeContext): Record<string, string> {
  const out: Record<string, string> = { [ATTR.theme]: c.tenantId };
  for (const a of AXES) out[ATTR[a]] = String(c[a]);
  return out;
}
export const attributeString = (c: ThemeContext): string => Object.entries(scopeAttributes(c)).map(([k, v]) => `${k}="${esc(v)}"`).join(' ');

/** Stylesheet links (with SRI) for the artifacts a context needs. `base` is the manifest's artifact URL prefix. */
export function themeLinks(m: ThemeManifestV1, c: ThemeContext, base: string): { href: string; integrity?: string; sha256: string }[] {
  assertContext(c, m);
  return artifactKeys(c).map((k) => { const a = m.artifacts[k]!; return { href: `${base}${a.path}`, sha256: a.sha256, ...(a.integrity ? { integrity: a.integrity } : {}) }; });
}

export function renderThemeHead(m: ThemeManifestV1, c: ThemeContext, base: string): string {
  return themeLinks(m, c, base).map((l) => `<link rel="stylesheet" href="${esc(l.href)}"${l.integrity ? ` integrity="${esc(l.integrity)}" crossorigin="anonymous"` : ''} data-gi-artifact="${l.sha256}">`).join('\n');
}

/** Initial snapshot shared by server and hydration (same context, so no theme mismatch on hydrate). */
export const snapshotJson = (m: ThemeManifestV1, c: ThemeContext): string =>
  JSON.stringify({ tenantId: m.tenantId, brandRevision: m.brandRevision, contentHash: m.contentHash, context: c }).replace(/</g, '\\u003c');

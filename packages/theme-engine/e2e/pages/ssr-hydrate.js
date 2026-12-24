// Hydration with the server snapshot: same context, so the first client render matches the SSR output.
import { createThemeEngine } from '/engine/gi-theme-engine.min.js';

const scope = document.getElementById('scope');
const snap = JSON.parse(document.getElementById('gi-theme-snapshot').textContent);
window.firstPaintTheme = getComputedStyle(scope).getPropertyValue('--gi-sys-color-surface-default').trim();
const manifest = await (await fetch(scope.dataset.giManifest)).json();
const engine = createThemeEngine({
  scope,
  authorize: (t) => t === snap.tenantId,
  artifactBase: (m) => `/themes/${m.tenantId}/r${m.brandRevision}/`,
  preferences: { v: 1, scheme: snap.context.scheme, contrast: snap.context.contrast, density: snap.context.density },
});
await engine.load(manifest);
window.hydrated = { snapshot: snap.context, context: engine.getContext(), surface: getComputedStyle(scope).getPropertyValue('--gi-sys-color-surface-default').trim() };

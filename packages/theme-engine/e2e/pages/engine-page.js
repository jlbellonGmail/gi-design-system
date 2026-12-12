// Exposes the engine bundle to Playwright tests. Loaded under a strict CSP (no inline script or style).
import * as gi from '/engine/gi-theme-engine.min.js';

const manifests = {};
async function manifest(tenant, revision = 1) {
  const key = `${tenant}/${revision}`;
  manifests[key] ??= await (await fetch(`/themes/${tenant}/r${revision}/manifest.json`)).json();
  return structuredClone(manifests[key]);
}
async function oracle(tenant, scheme, contrast) {
  const m = await manifest(tenant);
  return (await fetch(`/themes/${tenant}/r1/${m.artifacts[`tokens/${scheme}/${contrast}`].path}`)).json();
}
const violations = [];
document.addEventListener('securitypolicyviolation', (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
const base = (prefix = '') => (m) => `${prefix}/themes/${m.tenantId}/r${m.brandRevision}/`;
/** Engine on #id authorized for `tenants`; errors reported to window.errors. */
const make = (id, tenants, extra = {}) => gi.createThemeEngine({
  scope: document.getElementById(id), authorize: (t) => tenants.includes(t), artifactBase: base(extra.prefix ?? ''),
  onError: (e) => (window.errors ??= []).push(e.code), ...extra.options,
});
window.gi = { ...gi, manifest, oracle, violations, base, make };
window.giReady = true;

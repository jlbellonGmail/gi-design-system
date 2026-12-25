// White label: the active tenant's published revision through the installed @gi/theme-engine (every artifact is
// verified against the manifest); the GI theme of @gi/tokens when there is none. One engine per tenant: changing it
// disposes the engine, so no stylesheet, logo or cached revision of the previous tenant stays in the page.
import { createThemeEngine, loadAsset, readSystem, watchSystem, type ThemeEngine, type ThemeManifestV1, type UserPreferences } from '@gi/theme-engine';

export type BrandState = { kind: 'gi' } | { kind: 'tenant'; revision: number } | { kind: 'no-revision' } | { kind: 'unavailable' };

const giBase = (m: ThemeManifestV1) => `/themes/gi/r${m.brandRevision}/`;
const tenantBase = (m: ThemeManifestV1) => `/api/shell/themes/${m.tenantId}/r${m.brandRevision}/`;

export async function createBrand(scope: HTMLElement, logo: HTMLImageElement, initial: UserPreferences) {
  const res = await fetch('/themes/gi/manifest.json');
  if (!res.ok) throw new Error(`GI theme manifest: HTTP ${res.status}`);
  const gi = (await res.json()) as ThemeManifestV1;
  let prefs = initial;
  let engine: ThemeEngine | undefined;
  let stop = () => {};
  let logos: { light?: { url: string; alt: string }; dark?: { url: string; alt: string } } = {};
  let generation = 0;
  /** Requests of the brand being applied: cancelled as soon as another one, or none, replaces it. */
  let requests = new AbortController();
  const supersede = () => { requests.abort(); requests = new AbortController(); return ++generation; };

  const watch = () => { stop(); stop = watchSystem(window, prefs, (s) => { void engine?.setPreferences(prefs, s); }); };
  const hideLogo = () => {
    logo.hidden = true;
    logo.removeAttribute('src');
    logo.alt = '';
  };
  const clearLogo = () => {
    for (const l of Object.values(logos)) if (l) URL.revokeObjectURL(l.url);
    logos = {};
    hideLogo();
  };
  /** The logo of the effective scheme; the light one when the brand has no dark one. */
  const showLogo = () => {
    const l = (engine?.getContext()?.scheme === 'dark' && logos.dark) || logos.light;
    if (!l) return hideLogo();
    logo.src = l.url;
    logo.alt = l.alt;
    logo.hidden = false;
  };
  const create = (tenant: string) => {
    engine?.dispose();
    engine = createThemeEngine({
      scope, authorize: (t) => t === 'gi' || t === tenant, artifactBase: (m) => (m.tenantId === 'gi' ? giBase(m) : tenantBase(m)),
      fallback: gi, preferences: prefs, system: readSystem(window),
    });
    engine.subscribe(showLogo);
    watch();
    return engine;
  };

  /** A preference change re-applies the manifest being loaded and aborts the first load: that is not a failure. */
  async function load(into: ThemeEngine, manifest: ThemeManifestV1, mine: number) {
    for (;;) {
      try { return await into.load(manifest); }
      catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError') || mine !== generation) throw e; }
    }
  }

  /** Back to the GI theme with nothing of any tenant. */
  async function reset() {
    supersede();
    clearLogo();
    await create('gi').load(gi).catch(() => undefined);
  }

  async function apply(tenantId: string): Promise<BrandState> {
    const mine = supersede();
    const { signal } = requests;
    clearLogo();
    const current = create(tenantId);
    const fallback = async (state: BrandState) => { if (mine === generation) await current.load(gi).catch(() => undefined); return state; };
    const r = await fetch(`/api/shell/themes/${tenantId}/active`, { headers: { accept: 'application/json' }, signal }).catch(() => undefined);
    if (r?.status === 404) return fallback({ kind: 'no-revision' });
    const manifest = r?.ok ? ((await r.json().catch(() => undefined)) as ThemeManifestV1 | undefined) : undefined;
    if (mine !== generation) return { kind: 'gi' };
    if (manifest?.tenantId !== tenantId) return fallback({ kind: 'unavailable' });
    try { await load(current, manifest, mine); } catch { return fallback({ kind: 'unavailable' }); }
    if (current.manifest?.tenantId !== tenantId) return fallback({ kind: 'unavailable' });
    // Each logo is re-hashed against the manifest before it is shown; a mismatch shows none.
    for (const scheme of ['light', 'dark'] as const) {
      const asset = await loadAsset(manifest, `logo/${scheme}`, tenantBase(manifest), signal).catch(() => undefined);
      if (asset && mine === generation) logos[scheme] = asset;
      else if (asset) URL.revokeObjectURL(asset.url);
    }
    if (mine === generation) showLogo();
    return { kind: 'tenant', revision: manifest.brandRevision };
  }

  async function setPreferences(next: UserPreferences) {
    prefs = next;
    watch();
    await engine?.setPreferences(prefs, readSystem(window)).catch(() => undefined);
  }

  await reset();
  return { apply, reset, setPreferences };
}
export type Brand = Awaited<ReturnType<typeof createBrand>>;
